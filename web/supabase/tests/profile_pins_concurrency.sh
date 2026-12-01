#!/usr/bin/env bash
# PIN-3 / PIN-5 races for 20261210000000_profile_pins.sql, with two database sessions at once, as the signed-in owner:
#   1. Two pins at once when two are pinned already: exactly one gets the third place, the other the limit message.
#   2. A pin while the Stack is made Private (pin first, then the change): no pin is left on the Private Stack.
#   3. The same the other way round (the change first): the pin is refused.
#   4. Pinned A made Private while a different Stack C is pinned: places stay 1, 2 (no gap), and another eligible
#      Stack can still be pinned (third place).
#   5. The same with the pin first (held) and the change second.
#   6. A new pin order (held) while one of the pins is made Private: places stay consecutive.
#   7. A pin (held) while a pinned Stack is deleted: places stay consecutive and another Stack can still be pinned.
#   8–10. Deleting a pinned Stack against: an unpin, a new order, and another pinned Stack's deletion. In each, a session
#      takes the owner lock, waits a second, then touches the pin rows, while the deletion starts in that window: the
#      order that deadlocked when a deletion locked its pin row before the owner. No session may fail, places stay
#      consecutive, and another Stack still pins.
# Every session must succeed (no deadlock).
# Disposable stack_test_* database only (local socket); its test account is removed after.
#   profile_pins_concurrency.sh "host=/tmp port=55433 dbname=stack_test_x user=postgres"
set -euo pipefail
DB=$1
[[ "$DB" =~ host=/ && "$DB" =~ dbname=stack_test_[a-z0-9_]+ ]] || { echo "refusing: not a local stack_test_* database" >&2; exit 2; }
P=(psql -X -q -At -v ON_ERROR_STOP=1 "$DB")
uid=$(cat /proc/sys/kernel/random/uuid)
tmp=$(mktemp -d)
cleanup() { "${P[@]}" -c "delete from auth.users where id = '$uid'" >/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT

"${P[@]}" >/dev/null <<SQL
insert into auth.users (id, email) values ('$uid', 'pinrace.$uid@stack.test');
insert into public.profiles (id, handle, name) values ('$uid', 'pr' || left(replace('$uid', '-', ''), 12), 'Pin race') on conflict (id) do nothing;
insert into public.stacks (author_id, title, sections, status, visibility, line_count)
select '$uid', 'Race ' || n, '[{"label":null,"lines":[{"text":"One","link":null,"format":"num"}]}]', 'published', 'public', 1
  from generate_series(1, 20) n;
SQL
sid() { "${P[@]}" -c "select id from public.stacks where author_id = '$uid' and title = 'Race $1'"; }
# Runs SQL as the owner (signed in), inside one transaction; $2 seconds of holding before commit.
as_owner() {
  "${P[@]}" -c "begin; select set_config('request.jwt.claims', '{\"sub\":\"$uid\",\"role\":\"authenticated\"}', true); set local role authenticated; $1; select pg_sleep(${2:-0}); commit;"
}
pins() { "${P[@]}" -c "select coalesce(string_agg(s.title || '@' || p.position, ',' order by p.position), '') from public.profile_pins p join public.stacks s on s.id = p.stack_id where p.owner_id = '$uid'"; }
fail=0
# Starts a race from known pins: removes the owner's pins (directly), then pins the given Stacks in order, as the owner.
reset_pins() {
  "${P[@]}" -c "delete from public.profile_pins where owner_id = '$uid'" >/dev/null
  for n in "$@"; do as_owner "select public.pin_stack('$(sid "$n")')" >/dev/null; done
}

# 1. Race 1 and Race 2 pinned; Race 3 and Race 4 pinned at once.
as_owner "select public.pin_stack('$(sid 1)'); select public.pin_stack('$(sid 2)')" >/dev/null
( as_owner "select public.pin_stack('$(sid 3)')" 2 >/dev/null 2>"$tmp/a.err" && echo ok || echo refused ) > "$tmp/a" &
sleep 0.5
b=$({ as_owner "select public.pin_stack('$(sid 4)')" 2>&1 >/dev/null || true; } | grep -o 'You can pin up to 3. Unpin one first.' || echo "not refused")
wait
got=$(pins)
echo "1. A: $(cat "$tmp/a"); B: $b; pins: $got"
[[ "$(cat "$tmp/a")" == ok && "$b" == "You can pin up to 3. Unpin one first." && "$got" == "Race 1@1,Race 2@2,Race 3@3" ]] || { echo "FAIL 1"; fail=1; }

# 2. Unpin Race 3; pin Race 5 (held 2 s) while Race 5 is made Private.
as_owner "select public.unpin_stack('$(sid 3)')" >/dev/null
( as_owner "select public.pin_stack('$(sid 5)')" 2 >/dev/null 2>&1 && echo ok || echo refused ) > "$tmp/a" &
sleep 0.5
as_owner "select public.set_stack_visibility('$(sid 5)', 'private')" >/dev/null
wait
got=$(pins)
echo "2. pin: $(cat "$tmp/a"); then Private; pins: $got"
[[ "$got" == "Race 1@1,Race 2@2" ]] || { echo "FAIL 2"; fail=1; }

# 3. Race 6 made Private (held 2 s) while it's being pinned.
( as_owner "select public.set_stack_visibility('$(sid 6)', 'private')" 2 >/dev/null 2>&1 && echo ok || echo failed ) > "$tmp/a" &
sleep 0.5
c=$({ as_owner "select public.pin_stack('$(sid 6)')" 2>&1 >/dev/null || true; } | grep -o 'only your own Public stacks can be pinned' || echo "pinned")
wait
got=$(pins)
echo "3. Private: $(cat "$tmp/a"); pin: $c; pins: $got"
[[ "$(cat "$tmp/a")" == ok && "$c" == "only your own Public stacks can be pinned" && "$got" == "Race 1@1,Race 2@2" ]] || { echo "FAIL 3"; fail=1; }

# 4. Pins: Race 1@1, Race 2@2. Race 1 made Private (held 2 s) while Race 3 is pinned; then Race 4 still pins (third).
reset_pins 1 2
( as_owner "select public.set_stack_visibility('$(sid 1)', 'private')" 2 >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(head -c 200 "$tmp/a.err")" ) > "$tmp/a" &
sleep 0.5
b=$(as_owner "select public.pin_stack('$(sid 3)')" 2>&1 >/dev/null && echo ok || true)
wait
mid=$(pins)
d=$(as_owner "select public.pin_stack('$(sid 4)')" 2>&1 >/dev/null && echo ok || true)
got=$(pins)
echo "4. Private: $(cat "$tmp/a"); pin C: ${b:0:120}; pins: $mid; then pin D: ${d:0:120}; pins: $got"
[[ "$(cat "$tmp/a")" == ok && "$b" == ok && "$mid" == "Race 2@1,Race 3@2" && "$d" == ok && "$got" == "Race 2@1,Race 3@2,Race 4@3" ]] || { echo "FAIL 4"; fail=1; }

# 5. Pins: Race 2@1, Race 3@2. Race 7 pinned (held 2 s) while Race 2 is made Private; then Race 8 still pins (third).
reset_pins 2 3
( as_owner "select public.pin_stack('$(sid 7)')" 2 >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(head -c 200 "$tmp/a.err")" ) > "$tmp/a" &
sleep 0.5
b=$(as_owner "select public.set_stack_visibility('$(sid 2)', 'private')" 2>&1 >/dev/null && echo ok || true)
wait
mid=$(pins)
d=$(as_owner "select public.pin_stack('$(sid 8)')" 2>&1 >/dev/null && echo ok || true)
got=$(pins)
echo "5. pin: $(cat "$tmp/a"); Private: ${b:0:120}; pins: $mid; then pin: ${d:0:120}; pins: $got"
[[ "$(cat "$tmp/a")" == ok && "$b" == ok && "$mid" == "Race 3@1,Race 7@2" && "$d" == ok && "$got" == "Race 3@1,Race 7@2,Race 8@3" ]] || { echo "FAIL 5"; fail=1; }

# 6. Pins: Race 3, Race 7, Race 8. A new order Race 8, Race 7, Race 3 (held 2 s) while Race 7 is made Private.
reset_pins 3 7 8
( as_owner "select public.set_pin_order(array['$(sid 8)', '$(sid 7)', '$(sid 3)']::uuid[])" 2 >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(head -c 200 "$tmp/a.err")" ) > "$tmp/a" &
sleep 0.5
b=$(as_owner "select public.set_stack_visibility('$(sid 7)', 'private')" 2>&1 >/dev/null && echo ok || true)
wait
got=$(pins)
d=$(as_owner "select public.pin_stack('$(sid 9)')" 2>&1 >/dev/null && echo ok || true)
after=$(pins)
echo "6. order: $(cat "$tmp/a"); Private: ${b:0:120}; pins: $got; then pin: ${d:0:120}; pins: $after"
[[ "$(cat "$tmp/a")" == ok && "$b" == ok && "$got" == "Race 8@1,Race 3@2" && "$d" == ok && "$after" == "Race 8@1,Race 3@2,Race 9@3" ]] || { echo "FAIL 6"; fail=1; }

# 7. Pins: Race 8@1, Race 3@2. Race 10 pinned (held 2 s) while pinned Race 8 is deleted; then Race 4 still pins (third).
reset_pins 8 3
s8=$(sid 8)
( as_owner "select public.pin_stack('$(sid 10)')" 2 >/dev/null 2>"$tmp/a.err" && echo ok || echo "failed: $(head -c 200 "$tmp/a.err")" ) > "$tmp/a" &
sleep 0.5
b=$(as_owner "delete from public.stacks where id = '$s8'" 2>&1 >/dev/null && echo ok || true)
wait
mid=$(pins)
d=$(as_owner "select public.pin_stack('$(sid 4)')" 2>&1 >/dev/null && echo ok || true)
got=$(pins)
echo "7. pin: $(cat "$tmp/a"); delete: ${b:0:120}; pins: $mid; then pin: ${d:0:120}; pins: $got"
[[ "$(cat "$tmp/a")" == ok && "$b" == ok && "$mid" == "Race 3@1,Race 10@2" && "$d" == ok && "$got" == "Race 3@1,Race 10@2,Race 4@3" ]] || { echo "FAIL 7"; fail=1; }

# Runs as_owner in the background, writing "ok" or the error to $tmp/$1.
bg() { local f=$1; shift; ( as_owner "$@" >/dev/null 2>"$tmp/$f.err" && echo ok || echo "failed: $(tr '\n' ' ' < "$tmp/$f.err" | head -c 160)" ) > "$tmp/$f" & }

# 8. Pins: Race 11, 12, 13. Session U: unpin Race 13 (takes the owner lock), wait 1 s, unpin Race 11. Session D deletes
#    Race 11 meanwhile.
reset_pins 11 12 13
s11=$(sid 11)
bg u "select public.unpin_stack('$(sid 13)'); select pg_sleep(1); select public.unpin_stack('$s11')"
sleep 0.4
bg d "delete from public.stacks where id = '$s11'"
wait
mid=$(pins)
e=$(as_owner "select public.pin_stack('$(sid 19)')" 2>&1 >/dev/null && echo ok || true)
got=$(pins)
echo "8. unpin: $(cat "$tmp/u"); delete: $(cat "$tmp/d"); pins: $mid; then pin: ${e:0:120}; pins: $got"
[[ "$(cat "$tmp/u")" == ok && "$(cat "$tmp/d")" == ok && "$mid" == "Race 12@1" && "$e" == ok && "$got" == "Race 12@1,Race 19@2" ]] || { echo "FAIL 8"; fail=1; }

# 9. Pins: Race 14, 15, 16. Session R: unpin unpinned Race 20 (takes the owner lock), wait 1 s, new order 16, 15, 14.
#    Session D deletes Race 14 meanwhile.
reset_pins 14 15 16
s14=$(sid 14)
bg r "select public.unpin_stack('$(sid 20)'); select pg_sleep(1); select public.set_pin_order(array['$(sid 16)', '$(sid 15)', '$s14']::uuid[])"
sleep 0.4
bg d "delete from public.stacks where id = '$s14'"
wait
mid=$(pins)
e=$(as_owner "select public.pin_stack('$(sid 19)')" 2>&1 >/dev/null && echo ok || true)
got=$(pins)
echo "9. order: $(cat "$tmp/r"); delete: $(cat "$tmp/d"); pins: $mid; then pin: ${e:0:120}; pins: $got"
[[ "$(cat "$tmp/r")" == ok && "$(cat "$tmp/d")" == ok && "$mid" == "Race 16@1,Race 15@2" && "$e" == ok && "$got" == "Race 16@1,Race 15@2,Race 19@3" ]] || { echo "FAIL 9"; fail=1; }

# 10. Pins: Race 17, 18, 15. Session H holds the owner lock for 1.2 s (unpinning unpinned Race 20); sessions D1 and D2
#     delete Race 17 and Race 18 meanwhile, both waiting on it.
reset_pins 17 18 15
s17=$(sid 17); s18=$(sid 18)
bg h "select public.unpin_stack('$(sid 20)')" 1.2
sleep 0.3
bg d1 "delete from public.stacks where id = '$s17'"
sleep 0.3
bg d2 "delete from public.stacks where id = '$s18'"
wait
mid=$(pins)
e=$(as_owner "select public.pin_stack('$(sid 19)')" 2>&1 >/dev/null && echo ok || true)
got=$(pins)
echo "10. hold: $(cat "$tmp/h"); delete 17: $(cat "$tmp/d1"); delete 18: $(cat "$tmp/d2"); pins: $mid; then pin: ${e:0:120}; pins: $got"
[[ "$(cat "$tmp/h")" == ok && "$(cat "$tmp/d1")" == ok && "$(cat "$tmp/d2")" == ok && "$mid" == "Race 15@1" && "$e" == ok && "$got" == "Race 15@1,Race 19@2" ]] || { echo "FAIL 10"; fail=1; }

[[ $fail == 0 ]] && echo "PASS pin races" || exit 1
