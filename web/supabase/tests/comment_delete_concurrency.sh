#!/usr/bin/env bash
# CD-11 races for 20261214000000_comment_delete.sql, with two database sessions at once: a comment's author and its
# Stack's author delete the same comment together (each order, the first held for a second before it commits).
# The first deletes it (true), the second finds it already gone (false, no error, no wait left behind); the comment is
# gone, the Stack's count drops exactly once, and the Undo store holds one entry, the first deleter's.
# Disposable stack_test_* database only (local socket); its test accounts are removed after.
#   comment_delete_concurrency.sh "host=/tmp port=55433 dbname=stack_test_x user=postgres"
set -euo pipefail
DB=$1
[[ "$DB" =~ host=/ && "$DB" =~ dbname=stack_test_[a-z0-9_]+ ]] || { echo "refusing: not a local stack_test_* database" >&2; exit 2; }
P=(psql -X -q -At -v ON_ERROR_STOP=1 "$DB")
owner=$(cat /proc/sys/kernel/random/uuid)
author=$(cat /proc/sys/kernel/random/uuid)
sid=$(cat /proc/sys/kernel/random/uuid)
tmp=$(mktemp -d)
cleanup() { "${P[@]}" -c "delete from auth.users where id in ('$owner', '$author')" >/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT

"${P[@]}" >/dev/null <<SQL
insert into auth.users (id, email) values ('$owner', 'cdrace.o.$owner@stack.test'), ('$author', 'cdrace.a.$author@stack.test');
insert into public.profiles (id, handle, name) values
  ('$owner', 'co' || left(replace('$owner', '-', ''), 12), 'Race owner'),
  ('$author', 'ca' || left(replace('$author', '-', ''), 12), 'Race author')
on conflict (id) do nothing;
insert into public.stacks (id, author_id, title, sections, status, visibility, line_count)
values ('$sid', '$owner', 'Race comments', '[{"label":null,"lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1);
SQL
# Runs SQL as `$1` (signed in), in one transaction, holding $3 seconds before commit.
as() {
  "${P[@]}" -c "begin; set local \"request.jwt.claims\" = '{\"sub\":\"$1\",\"role\":\"authenticated\"}'; set local role authenticated; $2; select pg_sleep(${3:-0}); commit;" | head -1
}
fail=0

race() { # $1: label, $2: who goes first (held), $3: who goes second
  local cid; cid=$(cat /proc/sys/kernel/random/uuid)
  "${P[@]}" -c "insert into public.comments (id, stack_id, author_id, body) values ('$cid', '$sid', '$author', 'Race me')" >/dev/null
  local before; before=$("${P[@]}" -c "select comments_count from public.stacks where id = '$sid'")
  ( as "$2" "select public.delete_comment('$cid')" 1 > "$tmp/first" 2>"$tmp/first.err" || echo "error: $(cat "$tmp/first.err")" > "$tmp/first" ) &
  sleep 0.3
  local second; second=$(as "$3" "select public.delete_comment('$cid')" 2>&1 || true)
  wait
  local after; after=$("${P[@]}" -c "select comments_count from public.stacks where id = '$sid'")
  local row; row=$("${P[@]}" -c "select count(*) from public.comments where id = '$cid'")
  local kept; kept=$("${P[@]}" -c "select count(*) || ':' || coalesce(min(deleted_by::text), '-') from private.comment_trash where comment_id = '$cid'")
  echo "$1: first $(cat "$tmp/first"), second $second; row $row; count $before -> $after; Undo store $kept"
  [[ "$(cat "$tmp/first")" == t && "$second" == f && "$row" == 0 && "$after" == $((before - 1)) && "$kept" == "1:$2" ]] || { echo "FAIL $1"; fail=1; }
}

race "author first" "$author" "$owner"
race "owner first" "$owner" "$author"

[[ $fail == 0 ]] && echo "comment_delete_concurrency: all checks passed"
exit $fail
