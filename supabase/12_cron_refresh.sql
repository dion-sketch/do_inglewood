-- ============================================================
-- Do Inglewood — schedule the nightly event refresh
-- Calls the refresh-events Edge Function every night so the calendar
-- pulls fresh Ticketmaster events on its own. Run this AFTER you have
-- deployed the refresh-events function and set its TICKETMASTER_KEY.
-- ============================================================

-- 1) Enable the scheduler + HTTP extensions (one time)
create extension if not exists pg_cron;
create extension if not exists pg_net;

-- 2) Store your service-role key in Vault so it is NOT written in plain text
--    (Supabase Dashboard -> Project Settings -> API -> service_role key).
--    Run this ONCE, pasting your real key in place of <SERVICE_ROLE_KEY>:
--
--      select vault.create_secret('<SERVICE_ROLE_KEY>', 'di_service_role_key');
--
--    (To rotate later: select vault.update_secret(
--       (select id from vault.secrets where name='di_service_role_key'), '<NEW_KEY>');)

-- 3) Schedule the nightly refresh — 09:15 UTC ≈ 1:15 AM Pacific
select cron.schedule(
  'di-refresh-events-nightly',
  '15 9 * * *',
  $$
  select net.http_post(
    url     := 'https://eojlkqxnwzoelwvrxgzc.supabase.co/functions/v1/refresh-events',
    headers := jsonb_build_object(
                 'Content-Type', 'application/json',
                 'Authorization', 'Bearer ' ||
                   (select decrypted_secret from vault.decrypted_secrets where name = 'di_service_role_key')
               ),
    body    := '{}'::jsonb
  );
  $$
);

-- ---- Handy operations ----
-- See scheduled jobs:          select * from cron.job;
-- See recent runs:             select * from cron.job_run_details order by start_time desc limit 10;
-- Run it right now (test):     select net.http_post(
--                                url:='https://eojlkqxnwzoelwvrxgzc.supabase.co/functions/v1/refresh-events',
--                                headers:=jsonb_build_object('Content-Type','application/json',
--                                  'Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='di_service_role_key')),
--                                body:='{}'::jsonb);
-- Unschedule:                  select cron.unschedule('di-refresh-events-nightly');
