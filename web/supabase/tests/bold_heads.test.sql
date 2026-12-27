-- Regression tests for 20270114000000_bold_heads.sql (the editor menu's Bold). Run only on a disposable test database
-- that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/bold_heads.test.sql

begin;

insert into auth.users (id, email) values ('b01d0000-0000-4000-8000-0000000000a1', 'bold.a@stack.test');
insert into public.profiles (id, handle, name) values ('b01d0000-0000-4000-8000-0000000000a1', 'bolda', 'Bold A');

set local role authenticated;
select set_config('request.jwt.claim.sub', 'b01d0000-0000-4000-8000-0000000000a1', true);

create function pg_temp.draft(n int) returns uuid language sql as $$
  insert into public.drafts (id, content) values (('b01d0000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, '{}') returning id $$;
create function pg_temp.picks() returns jsonb language sql as $$ select '[{"label":"","lines":[{"text":"A pick","format":"num"}]}]'::jsonb $$;
create function pg_temp.bold(v_id uuid) returns boolean language sql as $$ select bold_heads from public.stacks where id = v_id $$;

do $$
declare a uuid; b uuid; c uuid; v timestamptz; v2 timestamptz;
begin
  -- 1. Publishing: bold unless Bold was turned off; left out (an older app) it's bold.
  a := public.publish_draft(pg_temp.draft(1), 'One', pg_temp.picks(), null, 'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  b := public.publish_draft(pg_temp.draft(2), 'Two', pg_temp.picks(), null, 'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}',
                            p_bold_heads => false);
  c := public.publish_draft(pg_temp.draft(3), 'Three', pg_temp.picks(), null, 'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}',
                            p_bold_heads => true);
  assert pg_temp.bold(a) and not pg_temp.bold(b) and pg_temp.bold(c), 'publish keeps Bold';

  -- 2. Editing: Bold changes with an edit, an edit that leaves it out keeps it, and it alone doesn't mark "Updated".
  select edited_at into v from public.stacks where id = a;
  v2 := public.publish_stack_edit(a, v, 'One', '', (select sections from public.stacks where id = a), 'public', '🎨', '#f6c45d', false, '', '{}',
                                  p_bold_heads => false);
  assert not pg_temp.bold(a), 'edit turns Bold off';
  assert v2 is not distinct from v, 'Bold alone does not move the Updated date';
  perform public.publish_stack_edit(a, v2, 'One', '', (select sections from public.stacks where id = a), 'public', '🎨', '#f6c45d', false, '', '{}');
  assert not pg_temp.bold(a), 'an edit without Bold keeps it';
  perform public.publish_stack_edit(a, v2, 'One!', '', (select sections from public.stacks where id = a), 'public', '🎨', '#f6c45d', false, '', '{}',
                                    p_bold_heads => true);
  assert pg_temp.bold(a) and (select title from public.stacks where id = a) = 'One!', 'Bold back on with a content change';
end $$;

rollback;
