-- Step 3 of the 20 categories (see 20261229000000_categories_20.sql). Apply only once the app with the 20
-- categories, 8 colours and 20 emoji is live: from here only the new values are offered. A new Stack can't publish
-- with an old emoji or colour or category; a Stack that has an old emoji keeps it, and editing it can keep it
-- (publish_stack_edit); old categories and colours written by an old tab are still turned into the new ones
-- (stacks_categories_20, buckets_color_8), but publishing refuses them first.
--
-- Rollback: rollback/20261230000000_categories_20_final.down.sql (back to step 1's lists).

begin;

create or replace function public.theme_emojis() returns text[] language sql immutable set search_path = ''
as $$ select array['🎨', '📚', '💼', '🎓', '🎟️', '👗', '🎬', '💰', '🍜', '🎮', '💪', '🏡', '🎧', '📰', '🌿', '👨‍👩‍👧', '🕊️',
                   '🔬', '⚾🏈🏀', '✈️'] $$;
create or replace function public.theme_colors() returns text[] language sql immutable set search_path = ''
as $$ select array['#f6c45d', '#ffb199', '#ff9ecb', '#c9b8ff', '#a9c7ff', '#8fe0b8', '#dde07c', '#ff9d94'] $$;
create or replace function public.stack_categories_list() returns text[] language sql immutable set search_path = ''
as $$ select array['Art & Design', 'Books & Writing', 'Business & Careers', 'Education', 'Events', 'Fashion & Beauty',
                   'Film, TV & Audio', 'Finance', 'Food & Drink', 'Games', 'Health & Fitness', 'Home', 'Music', 'News',
                   'Nature', 'Family', 'Beliefs', 'Science & Tech', 'Sports', 'Travel'] $$;

-- Anything written between steps 1 and 3 is already on the new values (the triggers); this is only a check that
-- nothing old is left before the lists narrow (an error stops the step and changes nothing).
do $$ begin
  if exists (select 1 from public.stacks where not (categories <@ public.stack_categories_list())
                                           or (theme_color is not null and not (theme_color = any (public.theme_colors()))))
     or exists (select 1 from public.buckets where not (color = any (public.theme_colors()))) then
    raise exception 'old categories or colours are still saved: run step 1 again first';
  end if;
end $$;

commit;
