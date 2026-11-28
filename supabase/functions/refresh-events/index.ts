// ============================================================
// Do Inglewood — refresh-events  (Supabase Edge Function)
//
// Pulls upcoming events for Inglewood's venues from the Ticketmaster
// Discovery API and upserts them into di_events. Run it on a nightly
// schedule (see supabase/12_cron_refresh.sql) and the calendar stays
// current on its own — no one has to hand-enter events.
//
// It ONLY touches rows it owns (id prefix "tm_", source "ticketmaster").
// Business-posted specials (source "business") and manual rows are never
// changed, so moderation + owner posts are safe.
//
// Env (set as Edge Function secrets):
//   TICKETMASTER_KEY            - your free Ticketmaster Discovery API key
//   SUPABASE_URL               - provided automatically by Supabase
//   SUPABASE_SERVICE_ROLE_KEY  - provided automatically by Supabase
// ============================================================
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";

const TM_KEY = Deno.env.get("TICKETMASTER_KEY") ?? "";
const SB_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SB_SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

// Map a Ticketmaster classification to our calendar categories
function toCategory(ev: any): string {
  const seg = ev?.classifications?.[0]?.segment?.name ?? "";
  switch (seg) {
    case "Music": return "Concert";
    case "Sports": return "Sports";
    case "Arts & Theatre": return "Comedy";
    case "Film": return "Special";
    default: return "Special";
  }
}

// Pick a good landscape image if one exists
function bestImage(ev: any): string | null {
  const imgs = Array.isArray(ev?.images) ? ev.images : [];
  const wide = imgs.filter((i: any) => i.ratio === "16_9").sort((a: any, b: any) => (b.width || 0) - (a.width || 0));
  return (wide[0]?.url) || (imgs[0]?.url) || null;
}

async function fetchInglewoodEvents(): Promise<any[]> {
  const out: any[] = [];
  const size = 100;
  for (let page = 0; page < 5; page++) {
    const url = new URL("https://app.ticketmaster.com/discovery/v2/events.json");
    url.searchParams.set("apikey", TM_KEY);
    url.searchParams.set("city", "Inglewood");
    url.searchParams.set("stateCode", "CA");
    url.searchParams.set("countryCode", "US");
    url.searchParams.set("size", String(size));
    url.searchParams.set("page", String(page));
    url.searchParams.set("sort", "date,asc");
    const res = await fetch(url.toString());
    if (!res.ok) throw new Error(`Ticketmaster ${res.status}: ${await res.text()}`);
    const data = await res.json();
    const events = data?._embedded?.events ?? [];
    out.push(...events);
    const totalPages = data?.page?.totalPages ?? 1;
    if (page >= totalPages - 1 || events.length === 0) break;
  }
  return out;
}

function toRow(ev: any) {
  const venue = ev?._embedded?.venues?.[0];
  const start = ev?.dates?.start ?? {};
  const price = ev?.priceRanges?.[0]?.min ?? null;
  return {
    id: "tm_" + ev.id,
    title: ev.name,
    venue: venue?.name ?? null,
    business_id: null,
    category: toCategory(ev),
    source: "ticketmaster",
    event_date: start.localDate ?? null,   // YYYY-MM-DD
    start_time: start.localTime ? start.localTime.slice(0, 5) : null,
    price_from: price != null ? Math.round(Number(price)) : null,
    url: ev.url ?? null,
    image_url: bestImage(ev),
    status: "live",
  };
}

Deno.serve(async (_req) => {
  const started = Date.now();
  try {
    if (!TM_KEY) throw new Error("TICKETMASTER_KEY is not set");
    const sb = createClient(SB_URL, SB_SERVICE);

    const events = await fetchInglewoodEvents();
    // Keep only Inglewood venues with a real date
    const rows = events
      .filter((ev) => {
        const city = ev?._embedded?.venues?.[0]?.city?.name ?? "";
        return /inglewood/i.test(city) && ev?.dates?.start?.localDate;
      })
      .map(toRow);

    let upserted = 0;
    if (rows.length) {
      const { error } = await sb.from("di_events").upsert(rows, { onConflict: "id" });
      if (error) throw error;
      upserted = rows.length;
    }

    // Tidy up: drop Ticketmaster rows whose date has passed
    const today = new Date().toISOString().slice(0, 10);
    await sb.from("di_events").delete().eq("source", "ticketmaster").lt("event_date", today);

    const body = {
      ok: true,
      fetched: events.length,
      upserted,
      venues: [...new Set(rows.map((r) => r.venue).filter(Boolean))],
      ms: Date.now() - started,
    };
    return new Response(JSON.stringify(body, null, 2), { headers: { "content-type": "application/json" } });
  } catch (e) {
    return new Response(JSON.stringify({ ok: false, error: String(e?.message ?? e) }), {
      status: 500, headers: { "content-type": "application/json" },
    });
  }
});
