-- Regression tests for 20270125000000_earns_commission.sql ("Earns commission"). Run only on a disposable test database
-- that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/earns_commission.test.sql

begin;

insert into auth.users (id, email) values
  ('ea4e0000-0000-4000-8000-0000000000a1', 'earn.a@stack.test'),
  ('ea4e0000-0000-4000-8000-0000000000b1', 'earn.b@stack.test'),
  ('ea4e0000-0000-4000-8000-0000000000c1', 'earn.c@stack.test');
insert into public.profiles (id, handle, name) values
  ('ea4e0000-0000-4000-8000-0000000000a1', 'earna', 'Earn A'),
  ('ea4e0000-0000-4000-8000-0000000000b1', 'earnb', 'Earn B'),
  ('ea4e0000-0000-4000-8000-0000000000c1', 'earnc', 'Earn C');

create function pg_temp.picks(urls text[]) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('label', '', 'lines',
    coalesce((select jsonb_agg(jsonb_build_object('text', 'Pick ' || u, 'format', 'num', 'link', u, 'links', jsonb_build_array(jsonb_build_object('url', u)))) from unnest(urls) u),
             '[{"text":"No link","format":"num"}]'::jsonb))) $$;
create function pg_temp.st(v_id uuid) returns public.stacks language sql as $$ select * from public.stacks where id = v_id $$;

set local role authenticated;

do $$
declare a uuid; b uuid; r uuid; c uuid; c2 uuid; v timestamptz; v2 timestamptz; s public.stacks;
begin
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000a1', true);
  insert into public.drafts (id, content) values ('ea4e0000-0000-4000-8000-000000000001', '{}'), ('ea4e0000-0000-4000-8000-000000000002', '{}');

  -- 1. Publishing: off when left out; on is kept.
  a := public.publish_draft('ea4e0000-0000-4000-8000-000000000001', 'One', pg_temp.picks(array['https://www.runshop.com/x/', 'https://trailgear.com']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}', p_earns_commission => true);
  b := public.publish_draft('ea4e0000-0000-4000-8000-000000000002', 'Two', pg_temp.picks(array['https://lucasrun.com']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  s := pg_temp.st(a);
  assert s.earns_commission, 'publish keeps on';
  assert (pg_temp.st(b)).earns_commission = false, 'left out: off';

  -- 2. Editing: the answer changes alone without moving the Updated date; left out it stays.
  select edited_at into v from public.stacks where id = a;
  v2 := public.publish_stack_edit(a, v, 'One', '', s.sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => false);
  assert (pg_temp.st(a)).earns_commission = false and v2 is not distinct from v, 'edit sets no without moving Updated';
  perform public.publish_stack_edit(a, v2, 'One', '', s.sections, 'public', '🎨', '#f6c45d', false, '', '{}');
  assert (pg_temp.st(a)).earns_commission = false, 'an edit without the answer keeps it';
  perform public.publish_stack_edit(a, v2, 'One', '', s.sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => true);

  -- 3. Only the owner: B can't change A's answer.
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000b1', true);
  begin
    perform public.publish_stack_edit(a, v2, 'One', '', s.sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_force => true, p_earns_commission => false);
    raise exception 'B changed A''s answer';
  exception when sqlstate 'P0002' then null;
  end;
  assert (pg_temp.st(a)).earns_commission, 'still yes';

  -- 4. B remixes A (A on): B is tagged too, with its own switch off.
  insert into public.drafts (id, content, remixed_from) values ('ea4e0000-0000-4000-8000-000000000003', '{}', a);
  r := public.publish_draft('ea4e0000-0000-4000-8000-000000000003', 'Remix', pg_temp.picks(array['http://runshop.com/x', 'https://mine.org']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  s := pg_temp.st(r);
  assert s.forked_from_id = a and s.commission_carried, 'B carries A''s tag';
  assert s.earns_commission = false, 'the remixer starts off';

  -- 5. A -> B -> C (Javonie Dec 31): C remixes B, whose switch is off. C is still tagged.
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000c1', true);
  insert into public.drafts (id, content, remixed_from) values ('ea4e0000-0000-4000-8000-000000000004', '{}', r);
  c := public.publish_draft('ea4e0000-0000-4000-8000-000000000004', 'Remix of a remix', pg_temp.picks(array['https://runshop.com/x']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  s := pg_temp.st(c);
  assert s.forked_from_id = r and s.commission_carried and not s.earns_commission, 'C carries the tag through B';
  --    And on to a remix of C.
  insert into public.drafts (id, content, remixed_from) values ('ea4e0000-0000-4000-8000-000000000005', '{}', c);
  c2 := public.publish_draft('ea4e0000-0000-4000-8000-000000000005', 'D', pg_temp.picks(array['https://runshop.com/x']), null,
                             'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  assert (pg_temp.st(c2)).commission_carried, 'D carries it too';

  -- 6. Fixed at publish: A turning off later, B editing, or B deleted don't remove C's tag.
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000a1', true);
  perform public.publish_stack_edit(a, (pg_temp.st(a)).edited_at, 'One', '', (pg_temp.st(a)).sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => false);
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000b1', true);
  perform public.publish_stack_edit(r, (pg_temp.st(r)).edited_at, 'Remix', '', pg_temp.picks(array['https://mine.org']), 'public', '🎨', '#f6c45d', false, '', '{}');
  assert (pg_temp.st(r)).commission_carried, 'an edit keeps B''s carried tag';
  delete from public.stacks where id = r;
  s := pg_temp.st(c);
  assert s.forked_from_id is null and s.commission_carried, 'C keeps it';

  -- 7. A remix of an untagged Stack isn't tagged (A is off now).
  insert into public.drafts (id, content, remixed_from) values ('ea4e0000-0000-4000-8000-000000000006', '{}', a);
  c2 := public.publish_draft('ea4e0000-0000-4000-8000-000000000006', 'E', pg_temp.picks(array['https://runshop.com/x']), null,
                             'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  assert not (pg_temp.st(c2)).commission_carried, 'an untagged original carries nothing';
end $$;

rollback;
