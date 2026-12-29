-- Follower and following counts show on profiles by default (Javonie, Dec 29).
--
-- * New accounts start with profiles.show_follow_counts on. The switch in
--   Edit profile stays, so anyone can still turn the counts off.
-- * Existing accounts are switched on too (Javonie's call). The old default was
--   off and nothing recorded who chose off, so every profile is switched on.

alter table public.profiles alter column show_follow_counts set default true;

update public.profiles set show_follow_counts = true where show_follow_counts = false;
