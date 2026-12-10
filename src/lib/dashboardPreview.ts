// Live preview of an html_dashboard page, rendered in the browser from the SAME template the Dagster asset uses
// (assets/sinks/html_dashboard/template.html.j2, written in syntax both Jinja2 and Nunjucks render). The agent
// supplies sample content + the style it put in the defs.yaml; we render it into a sandboxed iframe.
import nunjucks from "nunjucks";

export const DASHBOARD_TEMPLATE_URL =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/assets/sinks/html_dashboard/template.html.j2";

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
};

export type DashboardPreview = {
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
  env.addFilter("host", (u: unknown) => String(u).replace(/^https?:\/\/(www\.)?/, "").split("/")[0]);
  env.addFilter("json", (v: unknown) => safe(JSON.stringify(v).replace(/<\//g, "<\\/")));
  return env;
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
