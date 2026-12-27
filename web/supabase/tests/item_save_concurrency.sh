#!/usr/bin/env bash
# Races for 20270116000000_item_save_notifications.sql, with two database sessions at once (Javonie's review, Dec 27):
# the item_save notice's count must match the saver's items from that Stack however the changes overlap.
#   1. Two picks saved at once by the saver, through add_bucket_picks into two lists (the first held): count 2.
#   2. Two picks inserted at once straight into bucket_items, without the RPCs' profile lock (the first held), so only
#      the notice's own lock keeps them apart: count 4.
#   3. Those two removed at once, the same way: count 2.
#   4. With one item left, it is removed (held) while another is saved through the RPC: count 1, notice kept.
# Every session must succeed (no deadlock). Fails on the migration without its advisory lock (cases 2 and 3).
# Disposable stack_test_* database only (local socket); its test accounts are removed after.
#   item_save_concurrency.sh "host=/tmp port=55432 dbname=stack_test_x user=postgres"
set -euo pipefail
DB=$1
[[ "$DB" =~ host=/ && "$DB" =~ dbname=stack_test_[a-z0-9_]+ ]] || { echo "refusing: not a local stack_test_* database" >&2; exit 2; }
P=(psql -X -q -At -v ON_ERROR_STOP=1 "$DB")
author=$(cat /proc/sys/kernel/random/uuid)
saver=$(cat /proc/sys/kernel/random/uuid)
sid=$(cat /proc/sys/kernel/random/uuid)
tmp=$(mktemp -d)
cleanup() { "${P[@]}" -c "delete from auth.users where id in ('$author', '$saver')" >/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT

pk() { printf 'b0c0e700-0000-4000-8000-%012d' "$1"; }
"${P[@]}" >/dev/null <<SQL
insert into auth.users (id, email) values ('$author', 'isa.$author@stack.test'), ('$saver', 'iss.$saver@stack.test');
insert into public.profiles (id, handle, name) values
  ('$author', 'ia' || left(replace('$author', '-', ''), 12), 'Item author'),
  ('$saver', 'is' || left(replace('$saver', '-', ''), 12), 'Item saver') on conflict (id) do nothing;
insert into public.stacks (id, author_id, title, sections, status, visibility, line_count)
values ('$sid', '$author', 'Race items', jsonb_build_array(jsonb_build_object('label', null, 'lines', jsonb_build_array(
  jsonb_build_object('id', '$(pk 1)', 'text', 'One', 'link', null, 'format', 'num'),
  jsonb_build_object('id', '$(pk 2)', 'text', 'Two', 'link', null, 'format', 'num'),
  jsonb_build_object('id', '$(pk 3)', 'text', 'Three', 'link', null, 'format', 'num'),
  jsonb_build_object('id', '$(pk 4)', 'text', 'Four', 'link', null, 'format', 'num'),
  jsonb_build_object('id', '$(pk 5)', 'text', 'Five', 'link', null, 'format', 'num')))), 'published', 'public', 5);
SQL
# SQL as the saver (signed in), in one transaction, holding $2 seconds before commit.
as_saver() {
  "${P[@]}" -c "begin; set local \"request.jwt.claims\" = '{\"sub\":\"$saver\",\"role\":\"authenticated\"}'; set local \"request.jwt.claim.sub\" = '$saver'; set local role authenticated; $1; select pg_sleep(${2:-0}); commit;"
}
# SQL straight on the table (no RPC, so no profile lock), holding $2 seconds before commit.
raw() { "${P[@]}" -c "begin; $1; select pg_sleep(${2:-0}); commit;"; }
ins() { echo "insert into public.bucket_items (owner_id, bucket_id, stack_id, pick_id, kind, copy, position) values ('$saver', '$1', '$sid', '$(pk "$2")', 'pick', '{}', $2)"; }
del() { echo "delete from public.bucket_items where owner_id = '$saver' and pick_id = '$(pk "$1")'"; }
add() { echo "select public.add_bucket_picks('$1', '[{\"stack\":\"$sid\",\"pick\":\"$(pk "$2")\"}]') - 'ids' - 'back'"; }
items() { "${P[@]}" -c "select count(*) from public.bucket_items where owner_id = '$saver' and stack_id = '$sid'"; }
notice() { "${P[@]}" -c "select coalesce(string_agg(metadata->>'count', ','), 'none') from public.notifications where recipient_id = '$author' and actor_id = '$saver' and type = 'item_save'"; }
# Runs $1 (held a second) and, 0.3s later, $2 in two sessions; both must succeed.
both() {
  ( eval "$1" >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(cat "$tmp/a.err")" ) > "$tmp/a" &
  sleep 0.3
  ( eval "$2" >/dev/null 2>"$tmp/b.err" && echo ok || echo "failed: $(cat "$tmp/b.err")" ) > "$tmp/b"
  wait
  [[ "$(cat "$tmp/a")" == ok && "$(cat "$tmp/b")" == ok ]] || echo "sessions: $(cat "$tmp/a") / $(cat "$tmp/b")"
}
fail=0
check() { local n; n=$(notice); echo "$1. items: $(items), notice count: $n"; [[ "$n" == "$2" ]] || { echo "FAIL $1"; fail=1; }; }

X=$(as_saver "select id from public.create_bucket('Race X', (public.theme_emojis())[1], (public.theme_colors())[1])" | head -1)
Y=$(as_saver "select id from public.create_bucket('Race Y', (public.theme_emojis())[1], (public.theme_colors())[1])" | head -1)

r=$(both "as_saver $(printf %q "$(add "$X" 1)") 1" "as_saver $(printf %q "$(add "$Y" 2)")"); [[ -z "$r" ]] || { echo "$r"; fail=1; }
check 1 2
r=$(both "raw $(printf %q "$(ins "$X" 3)") 1" "raw $(printf %q "$(ins "$Y" 4)")"); [[ -z "$r" ]] || { echo "$r"; fail=1; }
check 2 4
r=$(both "raw $(printf %q "$(del 3)") 1" "raw $(printf %q "$(del 4)")"); [[ -z "$r" ]] || { echo "$r"; fail=1; }
check 3 2
"${P[@]}" -c "$(del 2)" >/dev/null
r=$(both "raw $(printf %q "$(del 1)") 1" "as_saver $(printf %q "$(add "$X" 5)")"); [[ -z "$r" ]] || { echo "$r"; fail=1; }
check 4 1

[[ $fail == 0 ]] && echo "item_save_concurrency: all passed" || { echo "item_save_concurrency: FAILED"; exit 1; }
