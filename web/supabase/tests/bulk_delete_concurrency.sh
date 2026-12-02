#!/usr/bin/env bash
# SEL-6 races for 20261211000000_bulk_delete.sql, with database sessions at once, as the signed-in owner:
#   1. The same request twice at once (a retry while the first is still running): one deletion, the same answer twice.
#   2. A bulk delete (held) while one of its Stacks is pinned: the pin waits, then is refused; no deadlock.
#   3. A bulk delete of a pinned Stack while an unpin and a new pin order hold the owner lock: both finish, no deadlock,
#      places stay consecutive.
#   4. Two bulk deletes sharing a Stack: the second refuses its whole set (nothing of it deleted).
# Disposable stack_test_* database only (local socket); its test account is removed after.
#   bulk_delete_concurrency.sh "host=/tmp port=55433 dbname=stack_test_x user=postgres"
set -euo pipefail
DB=$1
[[ "$DB" =~ host=/ && "$DB" =~ dbname=stack_test_[a-z0-9_]+ ]] || { echo "refusing: not a local stack_test_* database" >&2; exit 2; }
P=(psql -X -q -At -v ON_ERROR_STOP=1 "$DB")
uid=$(cat /proc/sys/kernel/random/uuid)
tmp=$(mktemp -d)
cleanup() { "${P[@]}" -c "delete from auth.users where id = '$uid'" >/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT

"${P[@]}" >/dev/null <<SQL
insert into auth.users (id, email) values ('$uid', 'bulkrace.$uid@stack.test');
insert into public.profiles (id, handle, name) values ('$uid', 'br' || left(replace('$uid', '-', ''), 12), 'Bulk race') on conflict (id) do nothing;
insert into public.stacks (author_id, title, sections, status, visibility, line_count)
select '$uid', 'Bulk ' || n, '[{"label":null,"lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1
  from generate_series(1, 12) n;
SQL
sid() { "${P[@]}" -c "select id from public.stacks where author_id = '$uid' and title = 'Bulk $1'"; }
ids() { local out=""; for n in "$@"; do out+="${out:+,}'$(sid "$n")'"; done; echo "array[$out]::uuid[]"; }
as_owner() {
  "${P[@]}" -c "begin; select set_config('request.jwt.claims', '{\"sub\":\"$uid\",\"role\":\"authenticated\"}', true); set local role authenticated; $1; select pg_sleep(${2:-0}); commit;"
}
left_() { "${P[@]}" -c "select coalesce(string_agg(replace(title, 'Bulk ', ''), ',' order by (replace(title, 'Bulk ', ''))::int), '') from public.stacks where author_id = '$uid'"; }
pins() { "${P[@]}" -c "select coalesce(string_agg(replace(s.title, 'Bulk ', '') || '@' || p.position, ',' order by p.position), '') from public.profile_pins p join public.stacks s on s.id = p.stack_id where p.owner_id = '$uid'"; }
# Background session: "ok" or the error in $tmp/$f, the function's number (if any) in $tmp/$f.out.
bg() { local f=$1; shift; ( if as_owner "$@" > "$tmp/$f.all" 2>"$tmp/$f.err"; then { grep -E '^[0-9]+$' "$tmp/$f.all" || true; } | head -1 > "$tmp/$f.out"; echo ok; else : > "$tmp/$f.out"; echo "failed: $(tr '\n' ' ' < "$tmp/$f.err" | head -c 160)"; fi ) > "$tmp/$f" & }
# Foreground session: everything it printed (errors included), on one line.
run() { { as_owner "$1" 2>&1 || true; } | tr '\n' ' '; }
fail=0

# 1. Bulk 1, 2 deleted with request R, twice at once.
req=$(cat /proc/sys/kernel/random/uuid)
set1=$(ids 1 2)
bg a "select public.delete_stacks($set1, 'public', '$req')" 2
sleep 0.5
bg b "select public.delete_stacks($set1, 'public', '$req')"
wait
echo "1. first: $(cat "$tmp/a") ($(cat "$tmp/a.out")); retry: $(cat "$tmp/b") ($(cat "$tmp/b.out")); left: $(left_)"
[[ "$(cat "$tmp/a")" == ok && "$(cat "$tmp/b")" == ok && "$(cat "$tmp/a.out")" == 2 && "$(cat "$tmp/b.out")" == 2 && "$(left_)" == "3,4,5,6,7,8,9,10,11,12" ]] || { echo "FAIL 1"; fail=1; }

# 2. Bulk 3, 4 deleted (held 2 s) while Bulk 4 is pinned.
set2=$(ids 3 4); s4=$(sid 4)
bg a "select public.delete_stacks($set2, 'public', gen_random_uuid())" 2
sleep 0.5
b=$(run "select public.pin_stack('$s4')")
wait
echo "2. delete: $(cat "$tmp/a"); pin: ${b:0:100}; left: $(left_); pins: $(pins)"
[[ "$(cat "$tmp/a")" == ok && "$b" == *"only your own Public stacks can be pinned"* && "$(left_)" == "5,6,7,8,9,10,11,12" && "$(pins)" == "" ]] || { echo "FAIL 2"; fail=1; }

# 3. Pins: Bulk 5, 6, 7. Session U: unpin unpinned Bulk 12 (owner lock), wait 1 s, new order 7, 6, 5. Session D deletes
#    Bulk 5 meanwhile.
as_owner "select public.pin_stack('$(sid 5)'); select public.pin_stack('$(sid 6)'); select public.pin_stack('$(sid 7)')" >/dev/null
set3=$(ids 5)
bg u "select public.unpin_stack('$(sid 12)'); select pg_sleep(1); select public.set_pin_order($(ids 7 6 5))"
sleep 0.4
bg d "select public.delete_stacks($set3, 'public', gen_random_uuid())"
wait
echo "3. order: $(cat "$tmp/u"); delete: $(cat "$tmp/d"); left: $(left_); pins: $(pins)"
[[ "$(cat "$tmp/u")" == ok && "$(cat "$tmp/d")" == ok && "$(left_)" == "6,7,8,9,10,11,12" && "$(pins)" == "7@1,6@2" ]] || { echo "FAIL 3"; fail=1; }

# 4. Bulk 8, 9 (held 2 s) and Bulk 9, 10 at once: the second refuses all; Bulk 10 stays.
set4a=$(ids 8 9); set4b=$(ids 9 10)
bg a "select public.delete_stacks($set4a, 'public', gen_random_uuid())" 2
sleep 0.5
b=$(run "select public.delete_stacks($set4b, 'public', gen_random_uuid())")
wait
echo "4. first: $(cat "$tmp/a"); second: ${b:0:100}; left: $(left_)"
[[ "$(cat "$tmp/a")" == ok && "$b" == *"no longer there to delete"* && "$(left_)" == "6,7,10,11,12" ]] || { echo "FAIL 4"; fail=1; }

[[ $fail == 0 ]] && echo "PASS bulk delete races" || exit 1
