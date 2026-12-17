/**
 * Blog loader — pulls the RSS 2.0 feed from the CLI repo's `blog/feed.xml`,
 * parses it into a post list, and fetches individual post markdown by slug.
 *
 * The RSS feed is the single source of truth for what's published — new
 * posts land in the UI as soon as `tools/generate_rss.py` is re-run and
 * committed.
 */

import {
  COMMUNITY_CLI_BRANCH,
  COMMUNITY_CLI_OWNER,
  COMMUNITY_CLI_RAW_BASE,
  COMMUNITY_CLI_REPO,
  COMMUNITY_CLI_TREE_BASE,
} from "../data/communityCliRepo";

export const COMMUNITY_BLOG_RAW_BASE = `${COMMUNITY_CLI_RAW_BASE}/blog`;

export const COMMUNITY_BLOG_FEED_URL = `${COMMUNITY_BLOG_RAW_BASE}/feed.xml`;

export const COMMUNITY_BLOG_TREE_WEB = `${COMMUNITY_CLI_TREE_BASE}/blog`;

export type BlogPost = {
  slug: string;
  title: string;
  description: string;
  author: string;
  date: Date;
};

function textContentOf(el: Element | null, tag: string): string {
  const child = el?.getElementsByTagName(tag)?.[0];
  return child?.textContent?.trim() ?? "";
}

/** Extract the slug from a raw.githubusercontent.com URL to a blog .md file. */
function slugFromUrl(url: string): string {
  const tail = url.split("/").pop() ?? "";
  return tail.replace(/\.md$/i, "");
}

let feedCache: BlogPost[] | null = null;

/**
 * Fetch + parse the RSS feed. Cached for the session — call
 * `invalidateBlogFeedCache()` after a publish to force re-fetch.
 */
export async function fetchBlogPosts(): Promise<BlogPost[]> {
  if (feedCache) return feedCache;
  const res = await fetch(COMMUNITY_BLOG_FEED_URL, { credentials: "omit" });
  if (!res.ok) {
    throw new Error(`Could not load blog feed (HTTP ${res.status})`);
  }
  const xml = await res.text();
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const parserError = doc.getElementsByTagName("parsererror")[0];
  if (parserError) {
    throw new Error("Blog feed XML did not parse cleanly.");
  }
  const items = Array.from(doc.getElementsByTagName("item"));
  const posts: BlogPost[] = items.map((item) => {
    const link = textContentOf(item, "link");
    const guid = textContentOf(item, "guid");
    // Prefer guid (raw URL) → slug. Fall back to link (blob URL) → slug.
    const slug = slugFromUrl(guid || link);
    const dateRaw = textContentOf(item, "pubDate");
    const date = new Date(dateRaw);
    // Dublin Core `dc:creator` for author (RSS 2.0 <author> requires email).
    const dcCreator = item.getElementsByTagNameNS(
      "http://purl.org/dc/elements/1.1/",
      "creator",
    )[0]?.textContent?.trim();
    return {
      slug,
      title: textContentOf(item, "title"),
      description: textContentOf(item, "description"),
      author: dcCreator || textContentOf(item, "author") || "Eric Thomas",
      date,
    };
  });
  posts.sort((a, b) => b.date.getTime() - a.date.getTime());
  feedCache = posts;
  return posts;
}

export function invalidateBlogFeedCache(): void {
  feedCache = null;
}

const markdownCache = new Map<string, string>();

/** Fetch a single post's raw markdown by slug. Cached per-session. */
export async function fetchBlogPostMarkdown(slug: string): Promise<string> {
  const cached = markdownCache.get(slug);
  if (cached) return cached;
  const url = `${COMMUNITY_BLOG_RAW_BASE}/${encodeURIComponent(slug)}.md`;
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) {
    throw new Error(
      `Could not load blog post ${slug} (HTTP ${res.status}). URL: ${url}`,
    );
  }
  const text = await res.text();
  markdownCache.set(slug, text);
  return text;
}

/** Strip the YAML frontmatter block from a raw post's markdown before rendering. */
export function stripFrontmatter(md: string): string {
  if (!md.startsWith("---")) return md;
  const match = md.match(/^---\n[\s\S]*?\n---\n?/);
  return match ? md.slice(match[0].length) : md;
}

/**
 * Human-friendly date string for post cards + detail pages.
 * Feed dates are calendar dates stored as midnight UTC, so format in UTC;
 * local time would show the previous day west of Greenwich.
 */
export function formatBlogDate(d: Date): string {
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

// ---------------------------------------------------------------------------
// Rich-HTML posts (opt-in)
//
// A post whose frontmatter has `html: <folder>/<file>.html` is shown as that
// page, in a sandboxed iframe, instead of its Markdown body. The Markdown
// body stays the fallback for GitHub, RSS readers and fetch failures.
// ---------------------------------------------------------------------------

/**
 * Serves the blog's asset files with real content types (raw.githubusercontent
 * serves everything as text/plain). jsDelivr caps files at 20 MB.
 */
export const COMMUNITY_BLOG_CDN_BASE = `https://cdn.jsdelivr.net/gh/${COMMUNITY_CLI_OWNER}/${COMMUNITY_CLI_REPO}@${COMMUNITY_CLI_BRANCH}/blog`;

/** Read one plain `key: value` line from a post's YAML frontmatter. */
export function frontmatterValue(md: string, key: string): string | null {
  const block = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!block) return null;
  const line = block[1]
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${key}:`));
  if (!line) return null;
  const value = line.slice(key.length + 1).trim().replace(/^["']|["']$/g, "");
  return value || null;
}

/**
 * The post's `html:` path, if it is a safe relative path inside blog/
 * (no scheme, no leading slash, no `..`), else null.
 */
export function blogHtmlPath(md: string): string | null {
  const p = frontmatterValue(md, "html");
  if (!p) return null;
  if (!/^[A-Za-z0-9._-]+(\/[A-Za-z0-9._-]+)*\.html?$/.test(p)) return null;
  if (p.split("/").includes("..")) return null;
  return p;
}

const htmlCache = new Map<string, string>();

/** Fetch a rich post's HTML file (relative to blog/). Cached per-session. */
export async function fetchBlogPostHtml(path: string): Promise<string> {
  const cached = htmlCache.get(path);
  if (cached) return cached;
  const url = `${COMMUNITY_BLOG_RAW_BASE}/${path}`;
  const res = await fetch(url, { credentials: "omit" });
  if (!res.ok) throw new Error(`Could not load ${path} (HTTP ${res.status})`);
  const text = await res.text();
  htmlCache.set(path, text);
  return text;
}

export const BLOG_HTML_HEIGHT_MESSAGE = "dcr-blog-html-height";
export const BLOG_HTML_THEME_MESSAGE = "dcr-blog-html-theme";

/**
 * Prepare a rich post's HTML for an iframe `srcdoc`:
 * - `<base href>` at the post's folder on the CDN, so relative images and
 *   video resolve with real content types; `target=_blank` opens links in a
 *   new tab (the iframe is sandboxed, so in-frame navigation is unwanted);
 * - `data-theme` on <html> to match the site's light/dark theme;
 * - a small script that reports the document height to the parent (so the
 *   iframe has no inner scrollbar) and applies theme changes it is sent.
 */
export function prepareBlogHtml(html: string, path: string, theme: "light" | "dark"): string {
  const folder = path.includes("/") ? path.slice(0, path.lastIndexOf("/") + 1) : "";
  const baseHref = `${COMMUNITY_BLOG_CDN_BASE}/${folder}`;
  const inject =
    `<base href="${baseHref}" target="_blank">` +
    `<style>html{overflow-y:hidden}</style>` +
    `<script>(function(){` +
    `var last=0;function send(){var b=document.body;if(!b)return;` +
    `var h=Math.ceil(b.getBoundingClientRect().height);` +
    `if(h&&h!==last){last=h;parent.postMessage({type:"${BLOG_HTML_HEIGHT_MESSAGE}",height:h},"*");}}` +
    `document.addEventListener("DOMContentLoaded",function(){send();` +
    `if(window.ResizeObserver)new ResizeObserver(send).observe(document.body);});` +
    `window.addEventListener("load",send);document.addEventListener("toggle",send,true);` +
    `if(document.fonts&&document.fonts.ready)document.fonts.ready.then(send);` +
    `window.addEventListener("message",function(e){var d=e.data;` +
    `if(d&&d.type==="${BLOG_HTML_THEME_MESSAGE}"&&(d.theme==="light"||d.theme==="dark"))` +
    `document.documentElement.setAttribute("data-theme",d.theme);});` +
    `})();</script>`;
  let out = html;
  // Theme on the root element (replace any existing data-theme).
  out = out.replace(/<html\b([^>]*)>/i, (_m, attrs: string) => {
    const cleaned = attrs.replace(/\sdata-theme=("[^"]*"|'[^']*'|\S+)/i, "");
    return `<html${cleaned} data-theme="${theme}">`;
  });
  if (/<head\b[^>]*>/i.test(out)) {
    out = out.replace(/<head\b[^>]*>/i, (m) => `${m}${inject}`);
  } else {
    out = `${inject}${out}`;
  }
  return out;
}
