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

  -- 4. B remixes A: the shared links are kept (one of A's, plus B's own), with A as the creator who earns.
  insert into public.drafts (id, content, remixed_from) values ('ea4e0000-0000-4000-8000-000000000003', '{}', a);
  r := public.publish_draft('ea4e0000-0000-4000-8000-000000000003', 'Remix', pg_temp.picks(array['http://runshop.com/x', 'https://mine.org']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  s := pg_temp.st(r);
  assert s.forked_from_id = a and s.origin_links = array['runshop.com/x'], 'remix keeps the original''s links';
  assert s.origin_earners = jsonb_build_object('runshop.com/x', jsonb_build_array('ea4e0000-0000-4000-8000-0000000000a1')), 'A earns from it';
  assert s.earns_commission = false, 'the remixer starts off';

  -- 5. A -> B -> C (Javonie Dec 31): C remixes B (B's switch off) and keeps A's link: C still shows A's commission.
  --    C's other link came from B only, so it isn't counted.
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000c1', true);
  insert into public.drafts (id, content, remixed_from) values ('ea4e0000-0000-4000-8000-000000000004', '{}', r);
  c := public.publish_draft('ea4e0000-0000-4000-8000-000000000004', 'Remix of a remix', pg_temp.picks(array['https://runshop.com/x', 'https://mine.org']), null,
                            'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  s := pg_temp.st(c);
  assert s.forked_from_id = r and s.origin_links = array['mine.org', 'runshop.com/x'], 'C''s links from B';
  assert s.origin_earners = jsonb_build_object('runshop.com/x', jsonb_build_array('ea4e0000-0000-4000-8000-0000000000a1')), 'C carries A''s commission through B';
  --    A fourth remix of C with only B's link: nothing to disclose.
  insert into public.drafts (id, content, remixed_from) values ('ea4e0000-0000-4000-8000-000000000005', '{}', c);
  c2 := public.publish_draft('ea4e0000-0000-4000-8000-000000000005', 'D', pg_temp.picks(array['https://mine.org']), null,
                             'numbered', '', 'public', '', '🎨', '#f6c45d', false, '{}');
  assert (pg_temp.st(c2)).origin_earners = '{}', 'B''s own link carries nothing';

  -- 6. A's later answer follows down the whole chain.
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000a1', true);
  select edited_at into v from public.stacks where id = a;
  perform public.publish_stack_edit(a, v, 'One', '', (pg_temp.st(a)).sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => false);
  assert (pg_temp.st(r)).origin_earners = '{}' and (pg_temp.st(c)).origin_earners = '{}', 'chain follows off';
  select edited_at into v from public.stacks where id = a;
  perform public.publish_stack_edit(a, v, 'One', '', (pg_temp.st(a)).sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => true);
  assert (pg_temp.st(c)).origin_earners = jsonb_build_object('runshop.com/x', jsonb_build_array('ea4e0000-0000-4000-8000-0000000000a1')), 'chain follows on';

  -- 7. B turns on too: C's links from B all count, with B first and A after on A's link.
  perform set_config('request.jwt.claim.sub', 'ea4e0000-0000-4000-8000-0000000000b1', true);
  perform public.publish_stack_edit(r, (pg_temp.st(r)).edited_at, 'Remix', '', (pg_temp.st(r)).sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => true);
  s := pg_temp.st(c);
  assert s.origin_earners = jsonb_build_object('mine.org', jsonb_build_array('ea4e0000-0000-4000-8000-0000000000b1'), 'runshop.com/x', jsonb_build_array('ea4e0000-0000-4000-8000-0000000000b1', 'ea4e0000-0000-4000-8000-0000000000a1')), 'B first, then A';
  assert (pg_temp.st(c2)).origin_earners = jsonb_build_object('mine.org', jsonb_build_array('ea4e0000-0000-4000-8000-0000000000b1')), 'D gets only B (A never had that link)';
  perform public.publish_stack_edit(r, (pg_temp.st(r)).edited_at, 'Remix', '', (pg_temp.st(r)).sections, 'public', '🎨', '#f6c45d', false, '', '{}', p_earns_commission => false);

  -- 8. B edits A's link out of B after C was made: C keeps A's commission (its copy still has the link).
  perform public.publish_stack_edit(r, (pg_temp.st(r)).edited_at, 'Remix', '', pg_temp.picks(array['https://mine.org']), 'public', '🎨', '#f6c45d', false, '', '{}');
  assert (pg_temp.st(r)).origin_links = array['runshop.com/x'], 'B''s links at publish stay (the app checks which are still in it)';
  assert (pg_temp.st(c)).origin_earners = jsonb_build_object('runshop.com/x', jsonb_build_array('ea4e0000-0000-4000-8000-0000000000a1')), 'C still carries A''s commission';

  -- 9. The middle Stack deleted: C keeps what it had.
  delete from public.stacks where id = r;
  s := pg_temp.st(c);
  assert s.forked_from_id is null and s.origin_earners = jsonb_build_object('runshop.com/x', jsonb_build_array('ea4e0000-0000-4000-8000-0000000000a1')), 'kept after B is deleted';
end $$;

rollback;
