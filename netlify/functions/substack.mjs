// Returns the latest Anxious Dawg Substack posts as JSON for the home page.
// Substack's RSS feed can't be read from the browser (no CORS), so this runs
// on Netlify and is cached at the edge for an hour.
const FEED = "https://anxiousdawg.substack.com/feed";

const pick = (xml, tag) => {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`));
  if (!m) return "";
  return m[1].replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
};
const strip = (html) =>
  html.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&")
      .replace(/&#39;|&#8217;/g, "’").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();

export const parse = (xml, limit = 3) =>
  [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, limit).map(([, it]) => {
    const enc = it.match(/<enclosure[^>]*url="([^"]+)"/);
    return {
      title: strip(pick(it, "title")),
      link: pick(it, "link"),
      date: pick(it, "pubDate"),
      excerpt: strip(pick(it, "description")).slice(0, 180),
      image: enc ? enc[1] : "",
    };
  });

export default async () => {
  try {
    const res = await fetch(FEED, { headers: { "user-agent": "anxiousdawg-site" } });
    if (!res.ok) throw new Error(`feed ${res.status}`);
    const posts = parse(await res.text());
    return Response.json({ posts }, {
      headers: { "cache-control": "public, max-age=300", "netlify-cdn-cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch (e) {
    return Response.json({ posts: [], error: String(e) }, { status: 200, headers: { "cache-control": "no-store" } });
  }
};

export const config = { path: "/api/substack" };
