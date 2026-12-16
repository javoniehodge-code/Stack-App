#!/usr/bin/env bash
# BD-10 races for 20261213000000_buckets.sql, with two database sessions at once, as the signed-in owner:
#   1. The same pick added to two buckets at once (the first held for a second): both succeed, and the pick ends in
#      the second only (one bucket per pick, 20261226000000: the second waits, then moves the copy). 1b: the same pick added to one bucket twice at once: one copy.
#   2. Two different picks added to one bucket at once: both succeed, with different places (1 and 2).
#   3. A bucket deleted (held) while a pick is added to it: both settle with no error left behind except the add's
#      "no such bucket", and the deleted bucket's items are in Unsorted with different places.
# Every session that should succeed must (no deadlock, no duplicate key).
# Disposable stack_test_* database only (local socket); its test account is removed after.
#   buckets_concurrency.sh "host=/tmp port=55433 dbname=stack_test_x user=postgres"
set -euo pipefail
DB=$1
[[ "$DB" =~ host=/ && "$DB" =~ dbname=stack_test_[a-z0-9_]+ ]] || { echo "refusing: not a local stack_test_* database" >&2; exit 2; }
P=(psql -X -q -At -v ON_ERROR_STOP=1 "$DB")
uid=$(cat /proc/sys/kernel/random/uuid)
sid=$(cat /proc/sys/kernel/random/uuid)
tmp=$(mktemp -d)
cleanup() { "${P[@]}" -c "delete from auth.users where id = '$uid'" >/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT

pk() { printf 'b0c0e700-0000-4000-8000-%012d' "$1"; }
"${P[@]}" >/dev/null <<SQL
insert into auth.users (id, email) values ('$uid', 'bkrace.$uid@stack.test');
insert into public.profiles (id, handle, name) values ('$uid', 'br' || left(replace('$uid', '-', ''), 12), 'Bucket race') on conflict (id) do nothing;
insert into public.stacks (id, author_id, title, sections, status, visibility, line_count)
values ('$sid', '$uid', 'Race picks', jsonb_build_array(jsonb_build_object('label', null, 'lines', jsonb_build_array(
  jsonb_build_object('id', '$(pk 1)', 'text', 'One', 'link', null, 'format', 'num'),
  jsonb_build_object('id', '$(pk 2)', 'text', 'Two', 'link', null, 'format', 'num'),
  jsonb_build_object('id', '$(pk 3)', 'text', 'Three', 'link', null, 'format', 'num'),
  jsonb_build_object('id', '$(pk 4)', 'text', 'Four', 'link', null, 'format', 'num')))), 'published', 'public', 4);
SQL
# Runs SQL as the owner (signed in), in one transaction, holding $2 seconds before commit.
as_owner() {
  "${P[@]}" -c "begin; set local \"request.jwt.claims\" = '{\"sub\":\"$uid\",\"role\":\"authenticated\"}'; set local role authenticated; $1; select pg_sleep(${2:-0}); commit;"
}
bucket() { as_owner "select id from public.create_bucket('$1', '⭐', 'oklch(86% 0.13 85)')" | head -1; }
add() { echo "select public.add_bucket_picks('$1', '[{\"stack\":\"$sid\",\"pick\":\"$(pk "$2")\"}]') - 'ids' - 'back'"; }
fail=0

X=$(bucket "Race X"); Y=$(bucket "Race Y"); Z=$(bucket "Race Z")

# 1. Pick 1 into X (held) and into Y at once.
( as_owner "$(add "$X" 1)" 1 >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(cat "$tmp/a.err")" ) > "$tmp/a" &
sleep 0.3
b=$(as_owner "$(add "$Y" 1)" 2>&1 | head -1 || true)
wait
got=$("${P[@]}" -c "select count(*) || ' in ' || string_agg(b.name, ',' order by b.name) from public.bucket_items i join public.buckets b on b.id = i.bucket_id where i.owner_id = '$uid' and i.pick_id = '$(pk 1)'")
echo "1. X: $(cat "$tmp/a"); Y: $b; pick 1: $got"
[[ "$(cat "$tmp/a")" == ok && "$b" == '{"kept": 0, "added": 0, "moved": 1}' && "$got" == "1 in Race Y" ]] || { echo "FAIL 1"; fail=1; }

# 1b. Pick 4 into X twice at once.
( as_owner "$(add "$X" 4)" 1 >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(cat "$tmp/a.err")" ) > "$tmp/a" &
sleep 0.3
b=$(as_owner "$(add "$X" 4)" 2>&1 | head -1 || true)
wait
got=$("${P[@]}" -c "select count(*) from public.bucket_items where owner_id = '$uid' and bucket_id = '$X' and pick_id = '$(pk 4)'")
echo "1b. first: $(cat "$tmp/a"); second: $b; copies: $got"
[[ "$(cat "$tmp/a")" == ok && "$b" == '{"kept": 1, "added": 0, "moved": 0}' && "$got" == "1" ]] || { echo "FAIL 1b"; fail=1; }

# 2. Picks 2 (held) and 3 into Z at once.
( as_owner "$(add "$Z" 2)" 1 >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(cat "$tmp/a.err")" ) > "$tmp/a" &
sleep 0.3
b=$(as_owner "$(add "$Z" 3)" 2>&1 | head -1 || true)
wait
got=$("${P[@]}" -c "select string_agg(position::text, ',' order by position) from public.bucket_items where owner_id = '$uid' and bucket_id = '$Z'")
echo "2. pick 2: $(cat "$tmp/a"); pick 3: $b; places: $got"
[[ "$(cat "$tmp/a")" == ok && "$b" == '{"kept": 0, "added": 1, "moved": 0}' && "$got" == "1,2" ]] || { echo "FAIL 2"; fail=1; }

# 3. Y (with pick 1) deleted, held, while pick 4 is added to Y (refused); then Z deleted: both buckets' items are
#    gone and Unsorted stays empty (deleting removes items, Javonie Dec 15).
( as_owner "select public.delete_bucket('$Y')" 1 >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(cat "$tmp/a.err")" ) > "$tmp/a" &
sleep 0.3
c=$({ as_owner "$(add "$Y" 4)" 2>&1 >/dev/null || true; } | grep -o 'no such bucket' || echo "added")
wait
as_owner "select public.delete_bucket('$Z')" >/dev/null
got=$("${P[@]}" -c "select count(*) from public.bucket_items where owner_id = '$uid' and (bucket_id is null or bucket_id in ('$Y', '$Z'))")
echo "3. delete Y: $(cat "$tmp/a"); add to Y: $c; items left in Unsorted, Y and Z: $got"
[[ "$(cat "$tmp/a")" == ok && "$c" == "no such bucket" && "$got" == "0" ]] || { echo "FAIL 3"; fail=1; }

[[ $fail == 0 ]] && echo "PASS bucket races" || { echo "FAIL bucket races"; exit 1; }
