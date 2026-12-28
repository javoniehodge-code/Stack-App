-- Rollback for 20270117000001_account_erase_schedule: no daily erase (the extensions and Vault entries stay).
select cron.unschedule('erase-accounts') where exists (select 1 from cron.job where jobname = 'erase-accounts');
drop function if exists public.erase_secret_ok(text);
