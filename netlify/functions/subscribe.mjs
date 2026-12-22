// Signs a reader up to the Anxious Dawg Substack from the timer's unlock screen.
// Substack has no official sign-up API and blocks browser requests (no CORS), so
// this posts to the same endpoint Substack's own embed form uses. If Substack
// changes or refuses it, the timer falls back to Substack's subscribe page.
const SITE = "https://anxiousdawg.substack.com";
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const reply = (body, status = 200) =>
  Response.json(body, { status, headers: { "cache-control": "no-store" } });

export const valid = (email) =>
  typeof email === "string" && email.length <= 254 && EMAIL.test(email.trim());

export default async (req) => {
  if (req.method !== "POST") return reply({ ok: false, error: "method" }, 405);

  let email = "";
  try { email = String((await req.json()).email || "").trim(); } catch (e) { /* bad body */ }
  if (!valid(email)) return reply({ ok: false, error: "email" }, 400);

  try {
    const res = await fetch(`${SITE}/api/v1/free`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", "user-agent": "anxiousdawg-site" },
      body: JSON.stringify({
        email,
        first_url: "https://anxiousdawg.com/timer/",
        first_referrer: "",
        current_url: "https://anxiousdawg.com/timer/",
        current_referrer: "",
        referral_code: "",
        source: "embed",
      }),
    });
    if (!res.ok) return reply({ ok: false, error: "substack", status: res.status }, 502);
    return reply({ ok: true });
  } catch (e) {
    return reply({ ok: false, error: "network" }, 502);
  }
};

export const config = { path: "/api/subscribe" };
