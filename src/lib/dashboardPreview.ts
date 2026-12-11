// Live preview of an html_dashboard page, rendered in the browser from the SAME template the Dagster asset uses
// (assets/sinks/html_dashboard/template.html.j2, written in syntax both Jinja2 and Nunjucks render). The agent
// supplies sample content + the style it put in the defs.yaml; we render it into a sandboxed iframe.
import nunjucks from "nunjucks";

export const DASHBOARD_TEMPLATE_URL =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/assets/sinks/html_dashboard/template.html.j2";
export const PDF_REPORT_TEMPLATE_URL =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/assets/sinks/pdf_report/template.html.j2";
export const STATIC_SITE_TEMPLATE_URL =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/assets/sinks/static_site/template.html.j2";

export type DashboardPreviewStyle = {
  theme?: "dark" | "light" | "auto";
  theme_toggle?: boolean;
  alt_colors?: Record<string, string>;
  layout?: "grid" | "columns" | "stack";
  accent?: string;
  colors?: Record<string, string>;
  font_family?: string;
  custom_css?: string;
  max_width?: number;
  card_min_width?: number;
  /** pdf_report only */
  logo_url?: string;
  page_size?: "LETTER" | "A4" | "LEGAL" | "TABLOID";
};

export type SiteType = "blog" | "directory" | "landing" | "changelog" | "map" | "dashboard";
const STATIC_SITE_BASE = STATIC_SITE_TEMPLATE_URL.replace(/template\.html\.j2$/, "");

/** dashboard previews: the page script and the defaults the component's model_dump fills in (shipped beside the template). */
export type DashboardAssets = { js: string; defaults: { config?: Row; tile?: Row; filter?: Row } };

export function loadDashboardAssets(): Promise<DashboardAssets> {
  return Promise.all([loadTemplate(STATIC_SITE_BASE + "dashboard.js"), loadTemplate(STATIC_SITE_BASE + "dashboard_defaults.json")]).then(
    ([js, defaults]) => ({ js, defaults: JSON.parse(defaults) }),
  );
}

export function needsDashboardAssets(preview: DashboardPreview): boolean {
  return preview.component === "static_site" && preview.site_type === "dashboard";
}

export type DashboardPreview = {
  /** Which component's template renders it: html_dashboard (default), pdf_report (template: report) or static_site. */
  component?: "html_dashboard" | "pdf_report" | "static_site" | "chatbot" | "transcript" | "audio" | "video";
  /** static_site only: which kind of site, plus the site-level fields and the options from its defs_snippet. */
  site_type?: SiteType;
  site?: { title?: string; tagline?: string; intro?: string; page_title?: string; footer?: string; logo_url?: string; nav?: Array<{ label: string; href: string }> };
  options?: { filters?: string[]; sort_by?: string[]; fields?: string[]; rank_by?: string; noun?: string; columns?: Record<string, string>;
    /** site_type dashboard: the defs_snippet's dashboard block (time_column, filters, tiles, ...). */
    dashboard?: Row };
  /** Sample dashboard document (html_dashboard DOCUMENT_SCHEMA, plus per-item data_metrics / series). */
  document: Record<string, unknown> & { items?: Array<Record<string, unknown>> };
  /** The same style values the html_dashboard defs_snippet uses. */
  style?: DashboardPreviewStyle;
  /** Optional: the user's own template_url, previewed instead of the built-in template. */
  template_url?: string;
};

const templateCache = new Map<string, Promise<string>>();

export function loadTemplate(url: string = DASHBOARD_TEMPLATE_URL): Promise<string> {
  if (!/^https:\/\//.test(url)) return Promise.reject(new Error("template_url must be https"));
  let p = templateCache.get(url);
  if (!p) {
    p = fetch(url).then((r) => {
      if (!r.ok) throw new Error(`template fetch failed: HTTP ${r.status}`);
      return r.text();
    });
    p.catch(() => templateCache.delete(url));
    templateCache.set(url, p);
  }
  return p;
}

const escapeHtml = (s: unknown) =>
  String(s)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&#34;")
    .replace(/'/g, "&#39;");

/** Mirror of html_dashboard's `rich` filter: escape, then **bold**, [text](https://...) links, line breaks. */
export function rich(v: unknown): string {
  if (v === null || v === undefined) return "";
  return escapeHtml(v)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\n/g, "<br>");
}

/** font_family / custom_css are inserted raw into <style>, like the Python component; it rejects '<', we strip it. */
const cssSafe = (s?: string) => (s ? s.replace(/</g, "") : undefined);

function makeEnv() {
  const env = new nunjucks.Environment(null, { autoescape: true });
  const safe = (s: string) => new nunjucks.runtime.SafeString(s);
  env.addFilter("rich", (v: unknown) => safe(rich(v)));
  env.addFilter("md", (v: unknown) => safe(md(v)));
  env.addFilter("host", (u: unknown) => String(u).replace(/^https?:\/\/(www\.)?/, "").split("/")[0]);
  env.addFilter("json", (v: unknown) => safe(JSON.stringify(v).replace(/<\//g, "<\\/")));
  return env;
}

export function previewTemplateUrl(preview: DashboardPreview): string {
  if (preview.template_url) return preview.template_url;
  if (preview.component === "static_site") return STATIC_SITE_TEMPLATE_URL;
  return preview.component === "pdf_report" ? PDF_REPORT_TEMPLATE_URL : DASHBOARD_TEMPLATE_URL;
}

/** Render either kind of preview with its component's template. */
export function renderPreview(template: string, preview: DashboardPreview, now = new Date(), assets?: DashboardAssets): string {
  if (preview.component === "chatbot") return renderChatPreview(preview);
  if (preview.component === "transcript") return renderTranscriptPreview(preview);
  if (preview.component === "audio") return renderAudioPreview(preview);
  if (preview.component === "video") return renderVideoPreview(preview);
  if (preview.component === "static_site") return renderSitePreview(template, preview, now, assets);
  return preview.component === "pdf_report"
    ? renderReportPreview(template, preview, now)
    : renderDashboardPreview(template, preview, now);
}

export function renderReportPreview(template: string, preview: DashboardPreview, now = new Date()): string {
  const doc = (preview.document ?? {}) as Record<string, unknown>;
  const style = preview.style ?? {};
  const logo = style.logo_url && /^(https:\/\/|data:image\/)/.test(style.logo_url) ? style.logo_url : undefined;
  const ctx = {
    title: "Report",
    ...doc,
    metrics: doc.metrics ?? doc.headline_metrics ?? [],
    sections: Array.isArray(doc.sections) ? doc.sections : [],
    tables: Array.isArray(doc.tables) ? doc.tables : [],
    accent: style.accent,
    colors: style.colors ?? {},
    font_family: cssSafe(style.font_family),
    custom_css: cssSafe(style.custom_css),
    logo_url: logo,
    page_size: style.page_size,
    generated_at: now.toLocaleDateString(undefined, { dateStyle: "long" }),
    preview_banner: "Preview with sample data, shown as a PDF page: your pipeline fills in real data on every run",
  };
  return makeEnv().renderString(template, ctx);
}

export function renderDashboardPreview(template: string, preview: DashboardPreview, now = new Date()): string {
  const doc = preview.document ?? {};
  const style = preview.style ?? {};
  const items = Array.isArray(doc.items) ? doc.items : [];
  const ctx = {
    title: "Dashboard",
    footer: undefined,
    ...doc,
    items,
    theme: style.theme === "light" || style.theme === "auto" ? style.theme : "dark",
    theme_toggle: Boolean(style.theme_toggle),
    alt_colors: style.alt_colors ?? {},
    layout: style.layout,
    accent: style.accent,
    colors: style.colors ?? {},
    font_family: cssSafe(style.font_family),
    custom_css: cssSafe(style.custom_css),
    max_width: style.max_width,
    card_min_width: style.card_min_width,
    max_sources: 6,
    has_series: items.some((i) => i && (i as Record<string, unknown>).series),
    generated_at: now.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }),
    history: [],
    preview_banner: "Preview with sample data — your pipeline fills in real data on every run",
  };
  return makeEnv().renderString(template, ctx);
}

// ---------------------------------------------------------------------------------------------- static_site

const inline = (text: string) =>
  escapeHtml(text)
    .replace(/`([^`]+)`/g, "<code>$1</code>")
    .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+|mailto:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^\w*])\*(?!\s)(.+?)(?<!\s)\*(?![\w*])/g, "$1<em>$2</em>");

/** Mirror of static_site's `md` filter: #/##/### headings, paragraphs, lists, > quotes, inline marks; all else escaped. */
export function md(v: unknown): string {
  if (v === null || v === undefined) return "";
  const out: string[] = [];
  let para: string[] = [];
  let quote: string[] = [];
  let list: "ul" | "ol" | null = null;
  const flush = () => {
    if (para.length) out.push(`<p>${para.map(inline).join("<br>")}</p>`);
    if (quote.length) out.push(`<blockquote><p>${quote.map(inline).join("<br>")}</p></blockquote>`);
    if (list) out.push(`</${list}>`);
    para = [];
    quote = [];
    list = null;
  };
  for (const raw of String(v).replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    if (!line.trim()) {
      flush();
      continue;
    }
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    const ul = /^\s*[-*]\s+(.*)$/.exec(line);
    const ol = /^\s*\d+[.)]\s+(.*)$/.exec(line);
    const q = /^>\s?(.*)$/.exec(line);
    if (h) {
      flush();
      const lvl = h[1].length + 1;
      out.push(`<h${lvl}>${inline(h[2])}</h${lvl}>`);
    } else if (ul || ol) {
      const kind = ul ? "ul" : "ol";
      if (para.length || quote.length || (list && list !== kind)) flush();
      if (!list) {
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((ul || ol)![1])}</li>`);
    } else if (q) {
      if (para.length || list) flush();
      quote.push(q[1]);
    } else {
      if (list || quote.length) flush();
      para.push(line.trim());
    }
  }
  flush();
  return out.join("\n");
}

type Row = Record<string, unknown>;
const blank = (v: unknown) => v === null || v === undefined || (typeof v === "string" && !v.trim()) || (typeof v === "number" && isNaN(v));
const slug = (v: unknown) => String(v ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 70) || "item";
const tagList = (v: unknown): string[] =>
  blank(v) ? [] : Array.isArray(v) ? v.filter((t) => !blank(t)).map(String) : String(v).split(/[,;|]/).map((t) => t.trim()).filter(Boolean);
const safeUrl = (v: unknown): string | undefined => {
  if (blank(v)) return undefined;
  const s = String(v).trim();
  if (/^(https?:|mailto:|data:image\/)/i.test(s)) return s;
  return s.split("/")[0].includes(":") ? undefined : s;
};
const fmt = (v: unknown): string => {
  if (blank(v)) return "";
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (typeof v === "number") return Number.isInteger(v) ? v.toLocaleString("en-US") : v.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return String(v);
};
const dateLabel = (v: unknown): string => {
  if (blank(v)) return "";
  const d = new Date(String(v).length === 10 ? `${v}T00:00:00` : String(v));
  return isNaN(d.getTime()) ? String(v) : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};
const title = (k: string) => k.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

/** Render one page of a static_site with its real template: the main page of each site type. */
export function renderSitePreview(template: string, preview: DashboardPreview, now = new Date(), assets?: DashboardAssets): string {
  const doc = (preview.document ?? {}) as Row;
  const style = preview.style ?? {};
  const site = preview.site ?? {};
  const opt = preview.options ?? {};
  const cols = opt.columns ?? {};
  const get = (r: Row, f: string) => {
    const v = r[cols[f] ?? f] ?? r[f];
    return blank(v) ? undefined : v;
  };
  const list = (k: string) => (Array.isArray(doc[k]) ? (doc[k] as Row[]) : Array.isArray(doc.rows) ? (doc.rows as Row[]) : []);
  const kind = preview.site_type ?? "landing";
  const ctx: Record<string, unknown> = {
    site: {
      title: (doc.site_title as string) ?? site.title ?? "My site",
      tagline: (doc.tagline as string) ?? site.tagline,
      nav: site.nav ?? [],
      footer: (doc.footer as string) ?? site.footer,
      logo_url: safeUrl(site.logo_url),
    },
    page: { title: (doc.page_title as string) ?? site.page_title },
    intro: (doc.intro as string) ?? site.intro,
    theme: style.theme === "dark" || style.theme === "auto" ? style.theme : "light",
    theme_toggle: Boolean(style.theme_toggle),
    accent: style.accent ?? "#4f46e5",
    colors: style.colors ?? {},
    font_family: cssSafe(style.font_family),
    custom_css: cssSafe(style.custom_css),
    root: "",
    generated_at: now.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }),
    preview_banner: "Preview with sample data: your pipeline fills in real data on every run",
  };

  if (kind === "dashboard") {
    if (!assets) throw new Error("dashboard preview needs dashboard.js");
    const { cfg, data } = dashboardPreviewData(opt.dashboard ?? {}, doc, assets.defaults, now);
    Object.assign(ctx, { kind: "dashboard", page: { title: (doc.page_title as string) ?? site.page_title }, dashboard: cfg, dashboard_data: data,
                         dashboard_js: assets.js });
  } else if (kind === "blog") {
    const posts = list("posts").map((r) => ({
      title: String(get(r, "title") ?? "Untitled"),
      href: "#",
      date: get(r, "date"),
      date_label: dateLabel(get(r, "date")),
      author: get(r, "author"),
      summary: get(r, "summary"),
      image: safeUrl(get(r, "image")),
      tags: tagList(get(r, "tags")),
    }));
    posts.sort((a, b) => String(b.date ?? "").localeCompare(String(a.date ?? "")));
    Object.assign(ctx, { kind: "blog_index", posts });
  } else if (kind === "directory") {
    const rows = list("items");
    let items = rows.map((r) => {
      const fields = (opt.fields ?? []).filter((c) => !blank(r[c])).map((c) => ({ label: title(c), value: fmt(r[c]) }));
      const tags = tagList(get(r, "tags"));
      return {
        title: String(get(r, "title") ?? "Untitled"),
        subtitle: get(r, "subtitle"),
        summary: get(r, "summary"),
        image: safeUrl(get(r, "image")),
        href: safeUrl(get(r, "url")),
        badge: get(r, "badge"),
        score_label: fmt(get(r, "score")),
        tags,
        fields,
        rank: undefined as number | undefined,
        facets: Object.fromEntries((opt.filters ?? []).map((f) => [slug(f), tagList(r[f]).join("|")])),
        sort: Object.fromEntries((opt.sort_by ?? []).map((k) => [slug(k), blank(r[k]) ? "" : String(r[k])])),
        search_text: [get(r, "title"), get(r, "subtitle"), get(r, "summary"), tags.join(" "), fields.map((f) => f.value).join(" ")]
          .filter(Boolean).join(" ").toLowerCase(),
        _rank: opt.rank_by ? Number(r[opt.rank_by]) : NaN,
      };
    });
    if (opt.rank_by) {
      items = [...items].sort((a, b) => (isNaN(b._rank) ? -Infinity : b._rank) - (isNaN(a._rank) ? -Infinity : a._rank));
      items.forEach((it, i) => (it.rank = i + 1));
    }
    const filters = (opt.filters ?? [])
      .map((f) => ({
        key: slug(f),
        label: title(f),
        options: [...new Set(items.flatMap((it) => (it.facets[slug(f)] || "").split("|").filter(Boolean)))].sort(),
      }))
      .filter((f) => f.options.length);
    const sort_options = (opt.sort_by ?? []).map((k) => ({ key: slug(k), label: title(k) }));
    Object.assign(ctx, { kind: "directory", items, filters, sort_options, noun: opt.noun });
  } else if (kind === "changelog") {
    const byVer = new Map<string, Row & { changes: Row[] }>();
    for (const e of Array.isArray(doc.entries) ? (doc.entries as Row[]) : []) {
      byVer.set(String(e.version ?? e.title ?? byVer.size), { ...e, changes: Array.isArray(e.changes) ? (e.changes as Row[]) : [] });
    }
    for (const r of Array.isArray(doc.rows) ? (doc.rows as Row[]) : []) {
      const v = String(get(r, "version") ?? "Unreleased");
      if (!byVer.has(v)) byVer.set(v, { version: v, date: get(r, "date"), title: get(r, "title"), changes: [] });
      const text = get(r, "text") ?? get(r, "summary");
      if (text) byVer.get(v)!.changes.push({ type: String(get(r, "type") ?? "other").toLowerCase(), text });
    }
    const entries = [...byVer.values()]
      .map((e) => ({
        ...e,
        date_label: dateLabel(e.date),
        anchor: slug(e.version ?? e.title),
        changes: e.changes.map((c) => ({ ...c, type: String(c.type ?? "other").toLowerCase() })),
      }))
      .sort((a, b) => String((b as Row).date ?? "").localeCompare(String((a as Row).date ?? "")));
    Object.assign(ctx, { kind: "changelog", entries });
  } else if (kind === "map") {
    const points = list("points")
      .map((r) => {
        const lat = Number(get(r, "lat"));
        const lon = Number(get(r, "lon"));
        if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
        const extra = (opt.fields ?? []).filter((c) => !blank(r[c])).map((c) => `${title(c)}: ${fmt(r[c])}`).join("; ");
        const color = get(r, "color");
        return {
          title: String(get(r, "title") ?? "Untitled"),
          subtitle: get(r, "subtitle"),
          body: [get(r, "summary"), extra].filter(Boolean).join(" ") || undefined,
          lat,
          lon,
          color: color && /^#[0-9a-fA-F]{3,8}$|^[a-z]+$/.test(String(color)) ? String(color) : undefined,
        };
      })
      .filter(Boolean);
    Object.assign(ctx, { kind: "map", points });
  } else {
    const d = { ...doc } as Row;
    const form = d.form as Row | undefined;
    if (form && form.action && !/^https:\/\//.test(String(form.action))) d.form = { ...form, action: undefined };
    Object.assign(ctx, { kind: "landing", doc: d, page: { title: null } });
  }
  return makeEnv().renderString(template, ctx);
}

// ---------------------------------------------------------------------------------------------- chatbot

/** A chat bot's answers live in Slack / Teams, not in a Dagster-rendered file, so there is no template to fetch:
 *  this draws a sample thread in that app's style. Text gets Slack-style formatting (*bold*, `code`, <url|label>). */
export function renderChatPreview(preview: DashboardPreview): string {
  const doc = (preview.document ?? {}) as Row;
  const teams = String(doc.platform ?? "slack").toLowerCase() === "teams";
  const bot = escapeHtml(doc.bot_name ?? "docs-bot");
  const channel = escapeHtml(String(doc.channel ?? (teams ? "General" : "ask-dagster")).replace(/^#+/, ""));
  const accent = (preview.style?.accent && /^#[0-9a-fA-F]{3,8}$/.test(preview.style.accent) ? preview.style.accent : teams ? "#5b5fc7" : "#4f46e5");
  const fmtMsg = (t: unknown) =>
    escapeHtml(t ?? "")
      .replace(/```([\s\S]*?)```/g, (_m, c) => `<pre>${c.replace(/^\n/, "")}</pre>`)
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/&lt;(https?:\/\/[^|&\s]+)\|([^&]+?)&gt;/g, '<a href="$1" target="_blank" rel="noopener">$2</a>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')
      .replace(/\*\*(.+?)\*\*|\*([^*\n]+)\*/g, (_m, a, b) => `<strong>${a ?? b}</strong>`)
      .replace(/\n/g, "<br>")
      .replace(/<\/pre><br>/g, "</pre>")
      .replace(/<pre>([\s\S]*?)<\/pre>/g, (_m, c) => `<pre>${c.replace(/<br>/g, "\n")}</pre>`);
  const msgs = (Array.isArray(doc.messages) ? (doc.messages as Row[]) : []).map((m, i) => {
    const isBot = String(m.from ?? "").toLowerCase() === "bot";
    const name = escapeHtml(isBot ? doc.bot_name ?? "docs-bot" : m.name ?? "Teammate");
    const sources = Array.isArray(m.sources) ? (m.sources as Row[]) : [];
    const src = sources
      .map((s) => ({ url: safeUrl(s.url), title: s.title ?? s.url }))
      .filter((s) => s.url && /^https?:/.test(s.url))
      .map((s) => `<a class="src" href="${escapeHtml(s.url)}" target="_blank" rel="noopener">${escapeHtml(s.title)}</a>`)
      .join("");
    const initials = name.replace(/&[^;]+;/g, "").split(/[\s-]+/).map((w) => w[0] ?? "").join("").slice(0, 2).toUpperCase();
    return `<div class="msg${isBot ? " bot" : ""}${i > 0 && !teams ? " reply" : ""}">
      <div class="av" ${isBot ? `style="background:${accent}"` : ""}>${isBot ? "&#9881;" : escapeHtml(initials)}</div>
      <div class="b"><div class="who">${name}${isBot ? '<span class="app">APP</span>' : ""}<span class="t">${escapeHtml(m.time ?? `9:${String(14 + i * 2).padStart(2, "0")} AM`)}</span></div>
      <div class="txt">${fmtMsg(m.text)}</div>${src ? `<div class="srcs">${src}</div>` : ""}</div></div>`;
  });
  const font = teams ? '"Segoe UI",-apple-system,sans-serif' : '-apple-system,BlinkMacSystemFont,"Segoe UI",Lato,sans-serif';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.5 ${font};color:#1d1c1d;background:${teams ? "#f5f5f5" : "#fff"}}
.banner{background:#f59e0b;color:#111;text-align:center;font:600 12px/1.4 sans-serif;padding:6px}
.head{display:flex;align-items:center;gap:8px;padding:12px 18px;border-bottom:1px solid #e5e5e5;background:#fff;font-weight:800}
.head .sub{font-weight:400;color:#616061;font-size:13px}
.thread{padding:14px 10px}.msg{display:flex;gap:10px;padding:8px 10px;border-radius:8px}
${teams ? ".msg{background:#fff;margin:0 0 10px;box-shadow:0 1px 2px rgba(0,0,0,.08)}.msg.bot{border-left:3px solid " + accent + "}" : ".msg:hover{background:#f8f8f8}.msg.reply{margin-left:22px;border-left:2px solid #e8e8e8;border-radius:0 8px 8px 0}"}
.av{width:36px;height:36px;border-radius:${teams ? "50%" : "6px"};background:#7c8a99;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;flex:none}
.b{min-width:0;flex:1}.who{font-weight:800;font-size:15px}.app{font-size:10px;font-weight:700;background:#e8e8e8;color:#616061;border-radius:3px;padding:1px 4px;margin-left:6px}
.t{font-weight:400;color:#616061;font-size:12px;margin-left:8px}.txt{margin-top:2px;overflow-wrap:anywhere}
a{color:#1264a3;text-decoration:none}a:hover{text-decoration:underline}
code{background:#f3f3f3;border:1px solid #e0e0e0;border-radius:3px;padding:0 4px;font-size:13px;color:#c01343}
pre{background:#f8f8f8;border:1px solid #e0e0e0;border-radius:6px;padding:8px 10px;font-size:12.5px;overflow:auto;white-space:pre;margin:6px 0}
.srcs{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}.src{font-size:12px;border:1px solid #ddd;border-radius:999px;padding:2px 9px;background:#fff}
.src::before{content:"\\1F4C4  "}
</style></head><body><div class="banner">Preview with sample questions: the real bot answers from your indexed docs</div>
<div class="head">${teams ? "" : "#"}${channel} <span class="sub">${teams ? "Microsoft Teams" : "Slack"} · @${bot}</span></div>
<div class="thread">${msgs.join("\n") || '<p style="color:#616061">No sample messages.</p>'}</div></body></html>`;
}

// ---------------------------------------------------------------------------------------------- media (transcript / audio / video)

const isLocalOnly = (p: DashboardPreview) => ["chatbot", "transcript", "audio", "video"].includes(p.component ?? "");
export { isLocalOnly as previewIsLocal };

const clock = (v: unknown) => {
  const n = Number(v);
  if (!isFinite(n) || n < 0) return blank(v) ? "" : String(v);
  const h = Math.floor(n / 3600), m = Math.floor((n % 3600) / 60), s = Math.floor(n % 60);
  return (h ? `${h}:${String(m).padStart(2, "0")}` : `${m}`) + `:${String(s).padStart(2, "0")}`;
};
const mediaAccent = (p: DashboardPreview, d: string) =>
  p.style?.accent && /^#[0-9a-fA-F]{3,8}$/.test(p.style.accent) ? p.style.accent : d;
const SPEAKER_COLORS = ["#4f46e5", "#0f766e", "#b45309", "#be185d", "#0369a1", "#4d7c0f"];

function mediaPage(title: string, banner: string, accent: string, body: string, script = ""): string {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
*{box-sizing:border-box}body{margin:0;font:15px/1.6 Inter,-apple-system,"Segoe UI",sans-serif;color:#0f172a;background:#f8fafc}
.banner{background:#f59e0b;color:#111;text-align:center;font:600 12px/1.4 sans-serif;padding:6px}
.wrap{max-width:860px;margin:0 auto;padding:22px}h1{font-size:24px;letter-spacing:-.02em;margin:0 0 4px}
.meta{color:#64748b;font-size:13px}.card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px 18px;margin-top:14px}
.card h2{font-size:13px;text-transform:uppercase;letter-spacing:.08em;color:${accent};margin:0 0 8px}
ul{margin:0;padding-left:20px}li{margin:4px 0}.pill{display:inline-block;font-size:12px;font-weight:600;border-radius:999px;padding:2px 9px;margin:2px 4px 2px 0;color:#fff}
.seg{display:grid;grid-template-columns:62px 1fr;gap:10px;padding:8px 0;border-top:1px solid #f1f5f9}.seg:first-child{border-top:0}
.ts{color:#94a3b8;font:12px/1.9 ui-monospace,monospace}.who{font-weight:700;font-size:13px}
.btn{display:inline-flex;align-items:center;gap:8px;border:0;border-radius:999px;padding:10px 16px;font:600 14px sans-serif;color:#fff;background:${accent};cursor:pointer}
.note{color:#64748b;font-size:12px;margin-top:6px}
</style></head><body><div class="banner">${escapeHtml(banner)}</div><div class="wrap">${body}</div>${script}</body></html>`;
}

/** What audio_diarized_transcriber (+ an LLM summary step) produces: speakers, timestamped segments, summary, action items. */
export function renderTranscriptPreview(preview: DashboardPreview): string {
  const d = (preview.document ?? {}) as Row;
  const accent = mediaAccent(preview, "#4f46e5");
  const segs = Array.isArray(d.segments) ? (d.segments as Row[]) : [];
  const speakers = [...new Set(segs.map((s) => String(s.speaker ?? "Speaker")))];
  const color = (sp: unknown) => SPEAKER_COLORS[Math.max(0, speakers.indexOf(String(sp ?? "Speaker"))) % SPEAKER_COLORS.length];
  const list = (k: string) => (Array.isArray(d[k]) ? (d[k] as unknown[]) : []);
  const body = `<h1>${escapeHtml(d.title ?? "Transcript")}</h1>
<div class="meta">${[d.date, d.duration && `${escapeHtml(d.duration)}`, speakers.length && `${speakers.length} speakers`].filter(Boolean).map((x) => escapeHtml(x)).join(" · ")}</div>
<div style="margin-top:8px">${speakers.map((s) => `<span class="pill" style="background:${color(s)}">${escapeHtml(s)}</span>`).join("")}</div>
${d.summary ? `<div class="card"><h2>Summary</h2><div>${rich(d.summary)}</div></div>` : ""}
${list("action_items").length ? `<div class="card"><h2>Action items</h2><ul>${list("action_items").map((a) => `<li>${rich(a)}</li>`).join("")}</ul></div>` : ""}
${list("topics").length ? `<div class="card"><h2>Topics</h2>${list("topics").map((t) => `<span class="pill" style="background:#64748b">${escapeHtml(t)}</span>`).join("")}</div>` : ""}
<div class="card"><h2>Transcript</h2>${segs
    .map((s) => `<div class="seg"><div class="ts">${clock(s.start_seconds ?? s.start)}</div><div><div class="who" style="color:${color(s.speaker)}">${escapeHtml(s.speaker ?? "Speaker")}</div>${escapeHtml(s.text ?? "")}</div></div>`)
    .join("") || '<div class="meta">No segments.</div>'}</div>`;
  return mediaPage(String(d.title ?? "Transcript"), "Preview with a sample transcript: your pipeline transcribes the real recordings", accent, body);
}

/** A podcast / narration episode (litellm_text_to_speech, cloud_text_to_speech_asset): player + script. The play
 *  button reads the script with the BROWSER's built-in voice, which is not the provider's voice. */
export function renderAudioPreview(preview: DashboardPreview): string {
  const d = (preview.document ?? {}) as Row;
  const accent = mediaAccent(preview, "#0f766e");
  const segs = Array.isArray(d.segments) ? (d.segments as Row[]) : d.script ? [{ speaker: d.voice ?? "Narrator", text: d.script }] : [];
  const lines = segs.map((s) => String(s.text ?? ""));
  const body = `<div style="display:flex;gap:16px;align-items:center">
<div style="width:92px;height:92px;border-radius:16px;background:linear-gradient(135deg,${accent},#0f172a);flex:none;display:flex;align-items:center;justify-content:center;color:#fff;font-size:34px">&#127897;</div>
<div><div class="meta">${escapeHtml(d.show ?? "Podcast")}${d.episode ? ` · ${escapeHtml(d.episode)}` : ""}</div><h1>${escapeHtml(d.title ?? "Episode")}</h1>
<div class="meta">${[d.duration, d.voice && `Voice: ${d.voice}`, d.provider].filter(Boolean).map((x) => escapeHtml(x)).join(" · ")}</div></div></div>
<div class="card"><button class="btn" id="play" type="button">&#9654; Play sample</button>
<div class="note">Plays the script with your browser's built-in voice so you can hear the pacing. The real episode uses ${escapeHtml(d.provider ?? "your text-to-speech provider")}'s voice.</div></div>
${d.summary ? `<div class="card"><h2>Show notes</h2><div>${rich(d.summary)}</div></div>` : ""}
<div class="card"><h2>Script</h2>${segs.map((s) => `<div class="seg"><div class="ts">${clock(s.start_seconds ?? s.start)}</div><div>${s.speaker ? `<div class="who">${escapeHtml(s.speaker)}</div>` : ""}${escapeHtml(s.text ?? "")}</div></div>`).join("")}</div>`;
  const script = `<script>(function(){var b=document.getElementById("play"),t=${JSON.stringify(lines).replace(/<\//g, "<\\/")},on=false;
if(!("speechSynthesis" in window)){b.disabled=true;b.textContent="Audio playback isn't available in this browser";return}
b.addEventListener("click",function(){if(on){speechSynthesis.cancel();on=false;b.innerHTML="&#9654; Play sample";return}
on=true;b.innerHTML="&#9632; Stop";t.forEach(function(x,i){var u=new SpeechSynthesisUtterance(x);u.rate=1.02;if(i===t.length-1)u.onend=function(){on=false;b.innerHTML="&#9654; Play sample"};speechSynthesis.speak(u)})})})();</script>`;
  return mediaPage(String(d.title ?? "Episode"), "Preview with a sample script: your pipeline generates the real audio", accent, body, script);
}

/** A storyboard of what veo_video_generation will be asked for: one card per clip (prompt, length, narration). */
export function renderVideoPreview(preview: DashboardPreview): string {
  const d = (preview.document ?? {}) as Row;
  const accent = mediaAccent(preview, "#be185d");
  const portrait = String(d.aspect_ratio ?? "16:9") === "9:16";
  const scenes = Array.isArray(d.scenes) ? (d.scenes as Row[]) : [];
  const total = scenes.reduce((n, s) => n + (Number(s.seconds) || 0), 0);
  const body = `<h1>${escapeHtml(d.title ?? "Video storyboard")}</h1>
<div class="meta">${[`${scenes.length} clip${scenes.length === 1 ? "" : "s"}`, total && `${total}s total`, d.aspect_ratio ?? "16:9", d.model].filter(Boolean).map((x) => escapeHtml(x)).join(" · ")}</div>
<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(${portrait ? 170 : 240}px,1fr));gap:14px;margin-top:14px">${scenes
    .map(
      (s, i) => `<div class="card" style="margin:0;padding:0;overflow:hidden">
<div style="aspect-ratio:${portrait ? "9/16" : "16/9"};background:linear-gradient(135deg,#0f172a,${accent});color:#fff;display:flex;flex-direction:column;justify-content:space-between;padding:10px 12px">
<div style="font:700 12px sans-serif;opacity:.85">CLIP ${i + 1}${s.seconds ? ` · ${escapeHtml(s.seconds)}s` : ""}</div>
<div style="font-size:13px;line-height:1.45">${escapeHtml(s.prompt ?? "")}</div></div>
<div style="padding:10px 12px">${s.narration ? `<div class="who">Narration</div><div style="font-size:13.5px">${escapeHtml(s.narration)}</div>` : ""}${s.caption ? `<div class="note">Caption: ${escapeHtml(s.caption)}</div>` : ""}</div></div>`,
    )
    .join("")}</div>
<div class="note" style="margin-top:12px">A storyboard, not rendered video: each card is the prompt veo_video_generation sends for one clip. Generating video is billed per second, so check the prompts here first (or run once with dry_run: true).</div>`;
  return mediaPage(String(d.title ?? "Storyboard"), "Storyboard preview: your pipeline generates the real clips", accent, body);
}

// ---------------------------------------------------------------------------------------------- dashboard sample data

/** Small seeded RNG so a preview looks the same on every render. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?/;

/**
 * The page config (defaults filled in, as the component's model_dump does) and {columns, types, rows} for a dashboard
 * preview. Rows: document.rows as given, or generated from document.sample {column: [values] | {min, max}} (first values
 * more common), with the time column spread over the last 30 days.
 */
export function dashboardPreviewData(dash: Row, doc: Row, defaults: DashboardAssets["defaults"], now = new Date()) {
  const tiles = (Array.isArray(dash.tiles) ? (dash.tiles as Row[]) : []).map((t) => ({ ...(defaults.tile ?? {}), ...t }));
  const filters = (Array.isArray(dash.filters) ? (dash.filters as unknown[]) : []).map((f) =>
    typeof f === "string" ? { ...(defaults.filter ?? {}), column: f } : { ...(defaults.filter ?? {}), ...(f as Row) },
  );
  const cfg: Row = { ...(defaults.config ?? {}), ...dash, tiles, filters };
  delete cfg.max_rows;
  delete cfg.live; // the preview embeds sample rows instead of calling a function
  const timeCol = typeof dash.time_column === "string" ? dash.time_column : undefined;
  let rows: Row[] = Array.isArray(doc.rows) ? (doc.rows as Row[]).slice(0, 2000) : [];
  if (!rows.length) {
    const sample = (doc.sample && typeof doc.sample === "object" ? doc.sample : {}) as Record<string, unknown>;
    const r = rng(7);
    const n = Math.min(Math.max(Number(doc.sample_rows) || 400, 20), 2000);
    const end = now.getTime();
    for (let i = 0; i < n; i++) {
      const row: Row = {};
      if (timeCol) row[timeCol] = new Date(end - Math.floor(r() * 30 * 86400e3)).toISOString().replace(/\.\d+Z$/, "Z");
      for (const [col, spec] of Object.entries(sample)) {
        if (col === timeCol) continue;
        if (Array.isArray(spec) && spec.length) {
          const w = spec.map((_, k) => 1 / (k + 1)); // first values more common
          let x = r() * w.reduce((a, b) => a + b, 0), k = 0;
          while ((x -= w[k]) > 0 && k < spec.length - 1) k++;
          row[col] = spec[k];
        } else if (spec && typeof spec === "object") {
          const { min = 0, max = 100 } = spec as { min?: number; max?: number };
          const v = min + (max - min) * r() * r(); // skewed toward the low end, like durations and amounts
          row[col] = Math.abs(max - min) >= 20 ? Math.round(v) : Math.round(v * 100) / 100;
        }
      }
      rows.push(row);
    }
    if (timeCol) rows.sort((a, b) => String(b[timeCol]).localeCompare(String(a[timeCol])));
  }
  const columns = [...new Set(rows.flatMap((row) => Object.keys(row)))];
  const types: Record<string, string> = {};
  for (const c of columns) {
    const vals = rows.map((row) => row[c]).filter((v) => v !== null && v !== undefined && v !== "");
    types[c] = c === timeCol || (vals.length && vals.every((v) => typeof v === "string" && ISO_TIME.test(v)))
      ? "time"
      : vals.length && vals.every((v) => typeof v === "number")
        ? "number"
        : "text";
  }
  const data = {
    columns,
    types,
    rows: rows.map((row) => columns.map((c) => {
      const v = row[c];
      if (v === undefined || v === null) return null;
      return types[c] === "text" ? String(v) : v;
    })),
  };
  return { cfg, data };
}
