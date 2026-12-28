-- Runs the erase-accounts Edge Function once a day at 04:17 UTC (Delete account: erase after 30 days; see
-- 20270117000000_account_deletion.sql and functions/erase-accounts).
--
-- The call carries a random secret that only lives in Vault ('erase_accounts_secret', made here inside the database,
-- never written down anywhere). The function checks it with erase_secret_ok(), so it needs no secret of its own.
-- Needs, set once outside the repo: the function's address in Vault,
--   select vault.create_secret('https://<project>.supabase.co/functions/v1/erase-accounts', 'erase_accounts_url');
-- The schedule is skipped where pg_cron or pg_net isn't available (a local test database).

-- For the erase-accounts function (service role only): true when the header holds the Vault secret.
create or replace function public.erase_secret_ok(p_secret text)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return coalesce(p_secret, '') <> '' and exists (
    select 1 from vault.decrypted_secrets where name = 'erase_accounts_secret' and decrypted_secret = p_secret);
end;
$$;
revoke all on function public.erase_secret_ok(text) from public, anon, authenticated;
grant execute on function public.erase_secret_ok(text) to service_role;

do $secret$
begin
  if not exists (select 1 from pg_namespace where nspname = 'vault') then
    raise notice 'Vault not available: no erase secret made';
    return;
  end if;
  if not exists (select 1 from vault.secrets where name = 'erase_accounts_secret') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'erase_accounts_secret');
  end if;
end;
$secret$;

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
