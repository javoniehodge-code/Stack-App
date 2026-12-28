-- Runs the erase-accounts Edge Function once a day at 04:17 UTC (Delete account: erase after 30 days; see
-- 20270117000000_account_deletion.sql and functions/erase-accounts).
--
-- Needs, set once outside the repo (they hold the secret):
--   select vault.create_secret('<random>', 'erase_accounts_secret');   -- the same value as the function's
--                                                                       -- ERASE_ACCOUNTS_SECRET
--   select vault.create_secret('https://<project>.supabase.co/functions/v1/erase-accounts', 'erase_accounts_url');
-- Skipped where pg_cron or pg_net isn't available (a local test database).
do $outer$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron')
     or not exists (select 1 from pg_available_extensions where name = 'pg_net') then
    raise notice 'pg_cron or pg_net not available: the erase schedule is skipped';
    return;
  end if;
  create extension if not exists pg_cron;
  create extension if not exists pg_net;
  perform cron.schedule(
    'erase-accounts',
    '17 4 * * *',
    $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'erase_accounts_url'),
        headers := jsonb_build_object(
          'content-type', 'application/json',
          'x-erase-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'erase_accounts_secret')),
        body := '{}'::jsonb)
    $job$);
end;
$outer$;
