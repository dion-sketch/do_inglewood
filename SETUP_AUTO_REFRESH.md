# Auto-Refresh Calendar — Setup (one-time, ~15 min)

This makes the Do Inglewood calendar **update itself every night** by pulling
real events for Inglewood's venues (SoFi, Kia Forum, Intuit Dome, YouTube
Theater, Cosm…) straight from Ticketmaster. After this, no one hand-enters
events — the calendar stays fresh on its own.

It only ever touches the events it pulls (tagged `ticketmaster`). Your
business-posted specials and anything you added by hand are never changed.

---

## Step 1 — Get a free Ticketmaster API key (5 min)
1. Go to **developer.ticketmaster.com** → **Sign up** (free).
2. Confirm your email, sign in, open **My Apps** → your default app.
3. Copy the **Consumer Key** (a long string). That's your key.

## Step 2 — Create the Edge Function (5 min)
1. In the **Supabase Dashboard** → left sidebar → **Edge Functions**.
2. Click **Deploy a new function** → **Via editor** → name it exactly
   `refresh-events`.
3. Delete the sample code, and paste in everything from
   `supabase/functions/refresh-events/index.ts`.
4. Click **Deploy**.

## Step 3 — Add your Ticketmaster key as a secret (2 min)
1. Still in **Edge Functions** → **Secrets** (or Project Settings → Edge
   Functions → Secrets).
2. Add a secret: name `TICKETMASTER_KEY`, value = the Consumer Key from Step 1.
   (`SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` are already provided
   automatically — you don't add those.)

## Step 4 — Test it once (1 min)
1. **Edge Functions** → `refresh-events` → **Invoke** (or the "Run" button).
2. You should get back something like:
   `{ "ok": true, "fetched": 40, "upserted": 38, "venues": ["SoFi Stadium", ...] }`
3. Open your app → **Events** — the calendar now shows the live pulled events.
   If you see `"ok": false`, the `error` message says what to fix (usually the
   key).

## Step 5 — Schedule it nightly (2 min)
1. Supabase → **SQL Editor**.
2. Get your **service-role key**: Project Settings → API → `service_role` key
   (copy it).
3. Open `supabase/12_cron_refresh.sql`, and in the **SQL Editor**:
   - Run the `create extension…` lines.
   - Run the Vault line **once**, pasting your service-role key:
     `select vault.create_secret('PASTE_SERVICE_ROLE_KEY', 'di_service_role_key');`
   - Run the `cron.schedule(...)` block.
4. Done. It now runs every night at ~1:15 AM Pacific.

---

## Check it's working
- See the schedule:   `select * from cron.job;`
- See recent runs:    `select * from cron.job_run_details order by start_time desc limit 5;`
- Count live events:  `select count(*) from di_events where source='ticketmaster';`

## Notes
- The app reads `di_events where status='live'`, so pulled events appear with
  no app change needed.
- Want the **City of Inglewood** community events too? That's an easy add-on to
  the same function — just ask.
- Turn it off anytime: `select cron.unschedule('di-refresh-events-nightly');`
