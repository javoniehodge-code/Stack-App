-- Undoes 20270120000000_feedback: removes Give feedback's functions and table (and every submission in it).
drop function if exists public.mod_feedback_set(uuid, text, text);
drop function if exists public.mod_feedback(text);
drop function if exists public.submit_feedback(text, text, boolean);
drop table if exists private.feedback;
