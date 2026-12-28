#!/usr/bin/env bash
# Races for 20270117000000_account_deletion.sql (Javonie's review, Dec 28): Keep my account and the erase job's claim
# must never both win, however they overlap. Two database sessions at once, the first held open a second:
#   1. Keep my account (held) while the erase job claims the account: the claim waits, then fails; the account is
#      kept and not claimed.
#   2. The erase job's claim (held) while Keep my account runs: Keep waits, then answers false; the deletion stays
#      and the claim stands.
#   3. A claim given back (the photo couldn't be removed): Keep my account works again.
#   4. A claim left by a run that stopped over an hour ago can be taken again; a fresh one can't be taken twice.
#   5. An account still inside its 30 days can't be claimed.
# Every session must succeed (no deadlock).
# Disposable stack_test_* database only (local socket); its test account is removed after.
#   account_erase_race.sh "host=/tmp port=55432 dbname=stack_test_x user=postgres"
set -euo pipefail
DB=$1
[[ "$DB" =~ host=/ && "$DB" =~ dbname=stack_test_[a-z0-9_]+ ]] || { echo "refusing: not a local stack_test_* database" >&2; exit 2; }
P=(psql -X -q -At -v ON_ERROR_STOP=1 "$DB")
me=$(cat /proc/sys/kernel/random/uuid)
tmp=$(mktemp -d)
cleanup() { "${P[@]}" -c "delete from auth.users where id = '$me'" >/dev/null; rm -rf "$tmp"; }
trap cleanup EXIT

"${P[@]}" >/dev/null <<SQL
insert into auth.users (id, email) values ('$me', 'er.$me@stack.test');
insert into public.profiles (id, handle, name) values ('$me', 'er' || left(replace('$me', '-', ''), 12), 'Erase race') on conflict (id) do nothing;
SQL
# Marks the account as asked to delete $1 days ago, with no claim (or a claim $2 hours old).
mark() {
  local held=null
  [[ -n "${2:-}" ]] && held="now() - interval '$2 hours'"
  "${P[@]}" -c "begin; select set_config('stack.account_deletion', 'on', true); update public.profiles set deleting_at = now() - interval '$1 days', erasing_at = $held where id = '$me'; commit;" >/dev/null
}
# Keep my account as the person (signed in), holding $1 seconds before commit; prints its answer.
keep() {
  "${P[@]}" -c "begin; set local \"request.jwt.claims\" = '{\"sub\":\"$me\",\"role\":\"authenticated\"}'; set local \"request.jwt.claim.sub\" = '$me'; set local role authenticated; select public.cancel_account_deletion(); select pg_sleep(${1:-0}); commit;" | head -1
}
# The erase job's claim (service role), holding $1 seconds before commit; prints its answer.
claim() {
  "${P[@]}" -c "begin; set local role service_role; select public.claim_account_for_erase('$me'); select pg_sleep(${1:-0}); commit;" | head -1
}
release() { "${P[@]}" -c "begin; set local role service_role; select public.release_account_erase('$me'); commit;" >/dev/null; }
state() { "${P[@]}" -c "select (deleting_at is not null)::text || ',' || (erasing_at is not null)::text from public.profiles where id = '$me'"; }
# Runs $1 (held a second) and, 0.3s later, $2; prints "first second" answers.
both() {
  ( eval "$1" > "$tmp/a" 2>"$tmp/a.err" || echo "failed: $(cat "$tmp/a.err")" > "$tmp/a" ) &
  sleep 0.3
  ( eval "$2" > "$tmp/b" 2>"$tmp/b.err" || echo "failed: $(cat "$tmp/b.err")" > "$tmp/b" )
  wait
  echo "$(cat "$tmp/a") $(cat "$tmp/b")"
}
fail=0
check() { local s; s=$(state); echo "$1. answers: $2, deleting,claimed: $s"; [[ "$2" == "$3" && "$s" == "$4" ]] || { echo "FAIL $1 (want answers $3, state $4)"; fail=1; }; }

mark 31
check 1 "$(both "keep 1" "claim")" "t f" "false,false"
mark 31
check 2 "$(both "claim 1" "keep")" "t f" "true,true"
release
check 3 "$(keep)" "t" "false,false"
mark 31 2
r1=$(claim); r2=$(claim)
check 4 "$r1 $r2" "t f" "true,true"
mark 10
check 5 "$(claim)" "f" "true,false"

[[ $fail == 0 ]] && echo "account_erase_race: all passed" || { echo "account_erase_race: FAILED"; exit 1; }
