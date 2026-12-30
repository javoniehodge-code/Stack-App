-- Regression tests for 20270125000000_earns_commission.sql ("Earns commission"). Run only on a disposable test database
-- that has it applied (never on live). Everything runs in one transaction and is rolled back.
--   psql "host=/tmp port=55433 dbname=<test db> user=postgres" -v ON_ERROR_STOP=1 -f web/supabase/tests/earns_commission.test.sql

begin;

insert into auth.users (id, email) values
  ('ea4e0000-0000-4000-8000-0000000000a1', 'earn.a@stack.test'),
  ('ea4e0000-0000-4000-8000-0000000000b1', 'earn.b@stack.test');
insert into public.profiles (id, handle, name) values
  ('ea4e0000-0000-4000-8000-0000000000a1', 'earna', 'Earn A'),
  ('ea4e0000-0000-4000-8000-0000000000b1', 'earnb', 'Earn B');

create function pg_temp.picks(urls text[]) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('label', '', 'lines',
    coalesce((select jsonb_agg(jsonb_build_object('text', 'Pick ' || u, 'format', 'num', 'link', u, 'links', jsonb_build_array(jsonb_build_object('url', u)))) from unnest(urls) u),
             '[{"text":"No link","format":"num"}]'::jsonb))) $$;
create function pg_temp.st(v_id uuid) returns public.stacks language sql as $$ select * from public.stacks where id = v_id $$;

set local role authenticated;

do $$
declare a uuid; b uuid; r uuid; v timestamptz; v2 timestamptz; s public.stacks;
begin
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000a1', true);
  insert into public.drafts (id, content) values ('ea4e0000-0000-4000-8000-000000000001', '{}'), ('ea4e0000-0000-4000-8000-000000000002', '{}');

  -- 1. Publishing: not asked yet when left out; yes is kept with the links it was given for.
  a := public.publish_draft('ea4e0000-0000-4000-8000-000000000001', 'One', pg_temp.picks(array['https://www.runshop.com/x/', 'https://trailgear.com']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}', p_earns_commission => true);
  b := public.publish_draft('ea4e0000-0000-4000-8000-000000000002', 'Two', pg_temp.picks(array['https://lucasrun.com']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  s := pg_temp.st(a);
  assert s.earns_commission and s.commission_links = array['runshop.com/x', 'trailgear.com'], 'publish keeps yes and its links';
  assert (pg_temp.st(b)).earns_commission is null and (pg_temp.st(b)).commission_links is null, 'left out: not asked yet';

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

  -- 4. B remixes A: the shared links are kept (one of A's, plus B's own), with A's answer.
  insert into public.drafts (id, content, remixed_from) values ('ea4e0000-0000-4000-8000-000000000003', '{}', a);
  r := public.publish_draft('ea4e0000-0000-4000-8000-000000000003', 'Remix', pg_temp.picks(array['http://runshop.com/x', 'https://mine.org']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  s := pg_temp.st(r);
  assert s.forked_from_id = a and s.origin_links = array['runshop.com/x'] and s.origin_earns, 'remix keeps the original''s links and answer';
  assert s.earns_commission is null, 'the remixer is not asked yet';

  -- 5. The original's later answer follows to the remix.
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000a1', true);
  select edited_at into v from public.stacks where id = a;
  perform public.publish_stack_edit(a, v, 'One', '', (pg_temp.st(a)).sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => false);
  assert not (pg_temp.st(r)).origin_earns, 'remix follows no';
  select edited_at into v from public.stacks where id = a;
  perform public.publish_stack_edit(a, v, 'One', '', (pg_temp.st(a)).sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => true);
  assert (pg_temp.st(r)).origin_earns, 'remix follows yes';

  -- 6. The original deleted: the remix keeps the links and the last answer.
  delete from public.stacks where id = a;
  s := pg_temp.st(r);
  assert s.forked_from_id is null and s.origin_earns and s.origin_links = array['runshop.com/x'], 'kept after the original is deleted';

  -- 7. The remix edited without the original's link: none left (never added back).
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000b1', true);
  perform public.publish_stack_edit(r, s.edited_at, 'Remix', '', pg_temp.picks(array['https://mine.org']), 'public', '🎨', '#f6c45d', false, '', '{}');
  assert (pg_temp.st(r)).origin_links = '{}', 'removed link leaves the remix';
  perform public.publish_stack_edit(r, (pg_temp.st(r)).edited_at, 'Remix', '', pg_temp.picks(array['https://mine.org', 'https://runshop.com/x']), 'public', '🎨', '#f6c45d', false, '', '{}');
  assert (pg_temp.st(r)).origin_links = '{}', 'adding it back does not bring it back';
end $$;

rollback;
