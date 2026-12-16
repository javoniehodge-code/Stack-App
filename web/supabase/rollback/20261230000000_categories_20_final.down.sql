-- Rollback for 20261230000000_categories_20_final.sql. Run by hand, then mark the migration reverted:
--   supabase migration repair --status reverted 20261230000000
-- Puts back step 1's lists (the new values and the old ones), as in 20261229000000_categories_20.sql.

begin;

create or replace function public.theme_emojis() returns text[] language sql immutable set search_path = ''
as $$ select array['🎨', '📚', '💼', '🎓', '🎟️', '👗', '🎬', '💰', '🍜', '🎮', '💪', '🏡', '🎧', '📰', '🌿', '👨‍👩‍👧', '🕊️',
                   '🔬', '⚾🏈🏀', '✈️'] || array['🍸', '☕', '📖', '🛍️', '🖥️', '🌮', '🌴', '✨'] $$;
create or replace function public.theme_colors() returns text[] language sql immutable set search_path = ''
as $$ select array['#f6c45d', '#ffb199', '#ff9ecb', '#c9b8ff', '#a9c7ff', '#8fe0b8', '#dde07c', '#ff9d94'] || array['oklch(86% 0.13 85)', 'oklch(84% 0.12 40)', 'oklch(84% 0.09 260)',
                                               'oklch(85% 0.1 160)', 'oklch(85% 0.1 340)', 'oklch(88% 0.12 110)'] $$;
create or replace function public.stack_categories_list() returns text[] language sql immutable set search_path = ''
as $$ select array['Art & Design', 'Books & Writing', 'Business & Careers', 'Education', 'Events', 'Fashion & Beauty',
                   'Film, TV & Audio', 'Finance', 'Food & Drink', 'Games', 'Health & Fitness', 'Home', 'Music', 'News',
                   'Nature', 'Family', 'Beliefs', 'Science & Tech', 'Sports', 'Travel'] || array['Technology', 'Business & Money', 'Learning', 'Health & Wellness',
                   'Travel & Places', 'Style & Shopping', 'Home & Living', 'Entertainment & Culture', 'Sports & Outdoors',
                   'Games & Hobbies'] $$;

commit;
