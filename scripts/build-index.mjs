// Refresh the cached Substack feed.
// Run with --fetch to retrieve the latest posts.

import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const POSTS = path.join(ROOT, "data", "substack.json");

const FEED_URL = "https://ananthhariharan.substack.com/feed";

// ---------- Substack ----------

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };

function decodeEntities(s) {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => NAMED[n.toLowerCase()] ?? m);
}

function plainText(s) {
  return decodeEntities(String(s).replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

function field(item, tag) {
  const m = item.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`));
  if (!m) return "";
  const cdata = m[1].match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return plainText(cdata ? cdata[1] : m[1]);
}

async function fetchPosts() {
  const res = await fetch(FEED_URL, { headers: { accept: "application/rss+xml, application/xml" } });
  if (!res.ok) throw new Error(`Substack feed: HTTP ${res.status}`);
  const xml = await res.text();

  const posts = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map(([, item]) => ({
    title: field(item, "title"),
    url: field(item, "link"),
    // Substack's description is the post's subtitle — the author's own words.
    subtitle: field(item, "description"),
    date: new Date(field(item, "pubDate")).toISOString(),
  }));

  if (posts.length === 0) throw new Error("Substack feed: no <item> elements found");
  return { fetchedAt: new Date().toISOString(), feed: FEED_URL, posts };
}

async function readCache() {
  try {
    return JSON.parse(await fs.readFile(POSTS, "utf8"));
  } catch {
    return null;
  }
}

async function loadPosts({ refresh }) {
  if (refresh) {
    const data = await fetchPosts();
    const cached = await readCache();
    // `fetchedAt` moves on every run; the posts are what matter. Leaving the
    // file untouched when nothing was published keeps the scheduled workflow
    // from committing a weekly no-op.
    if (cached && JSON.stringify(cached.posts) === JSON.stringify(data.posts)) {
      console.log(`data/substack.json: unchanged (${data.posts.length} posts).`);
      return cached.posts;
    }
    await fs.mkdir(path.dirname(POSTS), { recursive: true });
    await fs.writeFile(POSTS, `${JSON.stringify(data, null, 2)}\n`);
    console.log(`data/substack.json: ${data.posts.length} posts fetched.`);
    return data.posts;
  }

  const cached = await readCache();
  if (!cached) {
    console.log("data/substack.json missing — run with --fetch.");
    return [];
  }
  return cached.posts;
}

await loadPosts({ refresh: process.argv.includes("--fetch") });
