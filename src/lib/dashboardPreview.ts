// Live preview of an html_dashboard page, rendered in the browser from the SAME template the Dagster asset uses
// (assets/sinks/html_dashboard/template.html.j2, written in syntax both Jinja2 and Nunjucks render). The agent
// supplies sample content + the style it put in the defs.yaml; we render it into a sandboxed iframe.
import nunjucks from "nunjucks";

export const DASHBOARD_TEMPLATE_URL =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/assets/sinks/html_dashboard/template.html.j2";
export const PDF_REPORT_TEMPLATE_URL =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/assets/sinks/pdf_report/template.html.j2";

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

export type DashboardPreview = {
  /** Which component's template renders it: html_dashboard (default) or pdf_report (template: report). */
  component?: "html_dashboard" | "pdf_report";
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

export function previewTemplateUrl(preview: DashboardPreview): string {
  if (preview.template_url) return preview.template_url;
  return preview.component === "pdf_report" ? PDF_REPORT_TEMPLATE_URL : DASHBOARD_TEMPLATE_URL;
}

/** Render either kind of preview with its component's template. */
export function renderPreview(template: string, preview: DashboardPreview, now = new Date()): string {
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
