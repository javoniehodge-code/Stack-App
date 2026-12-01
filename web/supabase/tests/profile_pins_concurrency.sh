#!/usr/bin/env bash
# PIN-3 / PIN-5 races for 20261210000000_profile_pins.sql, with two database sessions at once, as the signed-in owner:
#   1. Two pins at once when two are pinned already: exactly one gets the third place, the other the limit message.
#   2. A pin while the Stack is made Private (pin first, then the change): no pin is left on the Private Stack.
#   3. The same the other way round (the change first): the pin is refused.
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
  from generate_series(1, 6) n;
SQL
sid() { "${P[@]}" -c "select id from public.stacks where author_id = '$uid' and title = 'Race $1'"; }
# Runs SQL as the owner (signed in), inside one transaction; $2 seconds of holding before commit.
as_owner() {
  "${P[@]}" -c "begin; select set_config('request.jwt.claims', '{\"sub\":\"$uid\",\"role\":\"authenticated\"}', true); set local role authenticated; $1; select pg_sleep(${2:-0}); commit;"
}
pins() { "${P[@]}" -c "select coalesce(string_agg(s.title || '@' || p.position, ',' order by p.position), '') from public.profile_pins p join public.stacks s on s.id = p.stack_id where p.owner_id = '$uid'"; }
fail=0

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

[[ $fail == 0 ]] && echo "PASS pin races" || exit 1
