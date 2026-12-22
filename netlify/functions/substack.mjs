// Returns the latest Anxious Dawg Substack posts as JSON for the home page.
// Substack can't be read from the browser (no CORS), so this runs on Netlify
// and is cached at the edge for an hour. It reads Substack's public archive
// listing first, because the RSS feed can come back empty (it did after the
// beehiiv import), and falls back to the RSS feed if the archive fails.
const SITE = "https://anxiousdawg.substack.com";
const FEED = `${SITE}/feed`;
const ARCHIVE = `${SITE}/api/v1/archive?sort=new&limit=12`;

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

const newestFirst = (a, b) => (Date.parse(b.date) || 0) - (Date.parse(a.date) || 0);

export const fromArchive = (data, limit = 3) => {
  const list = Array.isArray(data) ? data : data?.posts || [];
  return list
    .filter((p) => p && p.title && p.audience !== "only_paid" && p.audience !== "founding")
    .map((p) => ({
      title: String(p.title).trim(),
      link: p.canonical_url || `${SITE}/p/${p.slug}`,
      date: p.post_date || "",
      excerpt: String(p.subtitle || p.description || p.truncated_body_text || "").replace(/\s+/g, " ").trim().slice(0, 180),
      image: p.cover_image || "",
    }))
    .sort(newestFirst)
    .slice(0, limit);
};

const get = async (url) => {
  const res = await fetch(url, { headers: { "user-agent": "anxiousdawg-site", accept: "application/json, application/rss+xml" } });
  if (!res.ok) throw new Error(`${url} ${res.status}`);
  return res;
};

export default async () => {
  try {
    let posts = [];
    try { posts = fromArchive(await (await get(ARCHIVE)).json()); } catch (e) { /* fall back to RSS */ }
    if (!posts.length) posts = parse(await (await get(FEED)).text()).sort(newestFirst);
    return Response.json({ posts }, {
      headers: { "cache-control": "public, max-age=300", "netlify-cdn-cache-control": "public, s-maxage=3600, stale-while-revalidate=86400" },
    });
  } catch (e) {
    return Response.json({ posts: [], error: String(e) }, { status: 200, headers: { "cache-control": "no-store" } });
  }
};

export const config = { path: "/api/substack" };
