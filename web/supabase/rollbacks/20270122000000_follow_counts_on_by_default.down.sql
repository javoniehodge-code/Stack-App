-- Undoes 20270122000000_follow_counts_on_by_default: new accounts start with counts off again.
-- Profiles that were switched on stay on (nothing recorded which were off before).
alter table public.profiles alter column show_follow_counts set default false;
