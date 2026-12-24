/**
 * The component library as the DCC Agent and the MCP endpoint read it: the catalog, each component's schema and README,
 * worked examples and the skill's reference pages, all fetched from GitHub and cached in memory.
 */
// ── Manifest + docs cache ─────────────────────────────────────────────
export const RAW_BASE =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main";
export const MANIFEST_URL = `${RAW_BASE}/manifest.json`;

// Walkthroughs live in a separate repo (dagster-community-components-cli).
// Small index (~30k tokens) is inlined in the prompt; individual walkthrough
// files are fetched on demand via the fetch_walkthrough tool.
export const WALKTHROUGHS_RAW_BASE =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-community-components-cli/main/examples";
export const WALKTHROUGHS_INDEX_URL = `${WALKTHROUGHS_RAW_BASE}/README.md`;

// The dagster-community-components Claude Code skill (same repo, published
// for Claude Code / Claude.ai use) is plain markdown — no scripts — so it's
// just as fetchable here. SKILL.md itself (short: hard rules + CLI quick
// reference + decision table) is inlined in the static prompt; its deeper
// reference/*.md topic files are fetched on demand via fetch_skill_reference,
// mirroring fetch_walkthrough.
export const SKILL_RAW_BASE =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-community-components-cli/main/skills/dagster-community-components";
export const SKILL_MD_URL = `${SKILL_RAW_BASE}/SKILL.md`;
export const SKILL_REFERENCE_TOPICS = ["catalog", "cli", "writing-yaml", "demo-workflow"] as const;
export type SkillReferenceTopic = (typeof SKILL_REFERENCE_TOPICS)[number];

export const CACHE_TTL_MS = 5 * 60 * 1000;
export const SCHEMA_CACHE_TTL_MS = 30 * 60 * 1000;
export const READMES_CACHE_TTL_MS = 30 * 60 * 1000;

export type ManifestComponent = {
  id?: string;
  name?: string;
  path?: string;
  category?: string;
  description?: string;
  tags?: string[];
  keywords?: string[];
  vendor?: string;
  vendors?: string[];
  agent_hints?: Record<string, unknown>;
  produces?: string[];
  readme_url?: string;
  schema_url?: string;
  example_url?: string;
  component_type?: string;
  dependencies?: { pip?: string[] };
};
export type Manifest = { version: string; total?: number; components: ManifestComponent[] };

let cachedManifest: { at: number; data: Manifest } | null = null;
let cachedWalkthroughsIndex: { at: number; data: string } | null = null;
let cachedSkillMd: { at: number; data: string } | null = null;
const schemaCache: Map<string, { at: number; data: unknown }> = new Map();
const readmeCache: Map<string, { at: number; data: string }> = new Map();
const walkthroughCache: Map<string, { at: number; data: string }> = new Map();
const skillReferenceCache: Map<string, { at: number; data: string }> = new Map();

export async function loadManifest(): Promise<Manifest> {
  const now = Date.now();
  if (cachedManifest && now - cachedManifest.at < CACHE_TTL_MS) return cachedManifest.data;
  const r = await fetch(MANIFEST_URL);
  if (!r.ok) throw new Error(`manifest fetch failed: HTTP ${r.status}`);
  const data = (await r.json()) as Manifest;
  cachedManifest = { at: now, data };
  return data;
}

export async function loadWalkthroughsIndex(): Promise<string> {
  const now = Date.now();
  if (cachedWalkthroughsIndex && now - cachedWalkthroughsIndex.at < CACHE_TTL_MS) {
    return cachedWalkthroughsIndex.data;
  }
  const r = await fetch(WALKTHROUGHS_INDEX_URL);
  if (!r.ok) {
    // Non-fatal — agent can still function without the walkthroughs index.
    return "";
  }
  const data = await r.text();
  cachedWalkthroughsIndex = { at: now, data };
  return data;
}

export async function loadComponentSchema(component: ManifestComponent): Promise<unknown> {
  if (!component.schema_url) {
    return { error: `component '${component.name}' has no schema_url` };
  }
  const key = component.schema_url;
  const now = Date.now();
  const hit = schemaCache.get(key);
  if (hit && now - hit.at < SCHEMA_CACHE_TTL_MS) return hit.data;
  const r = await fetch(component.schema_url);
  if (!r.ok) return { error: `schema fetch failed for '${component.name}': HTTP ${r.status}` };
  const data = await r.json();
  schemaCache.set(key, { at: now, data });
  return data;
}

// Each component's attribute JSON schema, exactly what `dg check defs` validates YAML against.
// ~16 MB, so fetched once per warm instance and only when an answer is being checked.
export const LIBRARY_SNAPSHOT_URL =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/dagster_community_components/library_snapshot.json";
let snapshotPromise: Promise<Record<string, { schema?: Record<string, unknown> }>> | null = null;
let snapshotAt = 0;
export async function loadModelSchema(className: string): Promise<Record<string, unknown> | null> {
  if (!snapshotPromise || Date.now() - snapshotAt > SCHEMA_CACHE_TTL_MS) {
    snapshotAt = Date.now();
    snapshotPromise = fetch(LIBRARY_SNAPSHOT_URL).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  }
  const snap = await snapshotPromise;
  return snap[className]?.schema ?? null;
}

export async function loadComponentReadme(component: ManifestComponent): Promise<string> {
  if (!component.readme_url) {
    return `[error: component '${component.name}' has no readme_url]`;
  }
  const key = component.readme_url;
  const now = Date.now();
  const hit = readmeCache.get(key);
  if (hit && now - hit.at < READMES_CACHE_TTL_MS) return hit.data;
  const r = await fetch(component.readme_url);
  if (!r.ok) return `[error: README fetch failed for '${component.name}': HTTP ${r.status}]`;
  const text = await r.text();
  // Trim aggressively — READMEs can be 20+ KB and we don't want to blow
  // context. Cap at 12k chars per fetch; agent can re-fetch if truncated
  // matters to a specific answer.
  const trimmed = text.length > 12000
    ? text.slice(0, 12000) + `\n\n[... truncated at 12000 chars; full README at ${component.readme_url}]`
    : text;
  readmeCache.set(key, { at: now, data: trimmed });
  return trimmed;
}

export async function loadWalkthrough(slug: string): Promise<string> {
  const cleaned = slug.replace(/\.md$/i, "");
  const now = Date.now();
  const hit = walkthroughCache.get(cleaned);
  if (hit && now - hit.at < READMES_CACHE_TTL_MS) return hit.data;
  // Two layouts: examples/<slug>/README.md OR examples/<slug>.md (older).
  const candidates = [
    `${WALKTHROUGHS_RAW_BASE}/${cleaned}/README.md`,
    `${WALKTHROUGHS_RAW_BASE}/${cleaned}.md`,
  ];
  let lastStatus = 0;
  for (const url of candidates) {
    const r = await fetch(url);
    if (r.ok) {
      const text = await r.text();
      const trimmed = text.length > 20000
        ? text.slice(0, 20000) + `\n\n[... truncated at 20000 chars; full walkthrough at ${url}]`
        : text;
      walkthroughCache.set(cleaned, { at: now, data: trimmed });
      return trimmed;
    }
    lastStatus = r.status;
  }
  return `[error: walkthrough '${cleaned}' not found; last HTTP status ${lastStatus}]`;
}

export async function loadSkillMd(): Promise<string> {
  const now = Date.now();
  if (cachedSkillMd && now - cachedSkillMd.at < CACHE_TTL_MS) return cachedSkillMd.data;
  const r = await fetch(SKILL_MD_URL);
  if (!r.ok) {
    // Non-fatal — agent still works without it, just loses the hard-rules
    // recap and CLI quick reference in its static prompt.
    return "";
  }
  const data = await r.text();
  cachedSkillMd = { at: now, data };
  return data;
}

export async function loadSkillReference(topic: SkillReferenceTopic): Promise<string> {
  const now = Date.now();
  const hit = skillReferenceCache.get(topic);
  if (hit && now - hit.at < READMES_CACHE_TTL_MS) return hit.data;
  const url = `${SKILL_RAW_BASE}/reference/${topic}.md`;
  const r = await fetch(url);
  if (!r.ok) return `[error: skill reference '${topic}' fetch failed: HTTP ${r.status}]`;
  const text = await r.text();
  skillReferenceCache.set(topic, { at: now, data: text });
  return text;
}

// ── Compact catalog for the LLM prompt ────────────────────────────────
export function compactLine(c: ManifestComponent): string {
  const hints = c.agent_hints || {};
  const io =
    hints.input_type || hints.output_type
      ? ` [io: ${hints.input_type ?? "?"} → ${hints.output_type ?? "?"}]`
      : "";
  const vendor = c.vendor ? ` v:${c.vendor}` : "";
  const tagSet = new Set<string>();
  (c.tags || []).forEach((t) => tagSet.add(t));
  (c.keywords || []).forEach((t) => tagSet.add(t));
  const tags = Array.from(tagSet).slice(0, 10).join(",");
  // id is the real slug `dagster-component add <id>` needs — don't make
  // the model guess a snake_case transform of the display name, which
  // isn't always right (e.g. display name casing/words that don't map
  // 1:1 to the id).
  const id = c.id ? ` id:${c.id}` : "";
  return `${c.name}${id} (${c.category})${vendor}${io} — ${c.description}${tags ? ` #${tags}` : ""}`;
}

// ── Relevance ranking (no longer a lossy pre-filter — sorts the FULL
// catalog so likely matches render first; nothing is dropped) ─────────
const STOPWORDS = new Set([
  "a", "an", "the", "and", "or", "of", "to", "in", "on", "for", "with", "into",
  "from", "at", "by", "as", "is", "are", "be", "my", "our", "your", "their",
  "every", "each", "some", "all", "any", "that", "this", "these", "those",
  "then", "want", "need", "would", "like", "please", "just", "also", "how",
  "what", "when", "where", "who", "why", "should", "can", "could", "will",
  "do", "does", "make", "run", "get", "set",
]);

export function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9_]+/g) || []).filter(
    (t) => t.length > 1 && !STOPWORDS.has(t),
  );
}

/** Sorts (never truncates) the catalog by relevance to `intent`, with
 * playbook-named components boosted to the front. `topK` is optional —
 * pass it only for the narrower README-body-search shortlist, which has
 * a real cost (one HTTP fetch per candidate), unlike this ranking pass. */
export function scoreCatalog(
  components: ManifestComponent[],
  intent: string,
  boostNames: Set<string>,
  topK?: number,
): ManifestComponent[] {
  const intentTokens = tokenize(intent);
  const intentSet = new Set(intentTokens);

  const scored = components
    .filter((c) => c.name)
    .map((c) => {
      const nameToks = tokenize(c.name || "");
      const descToks = tokenize(c.description || "");
      const tagToks = [
        ...tokenize((c.tags || []).join(" ")),
        ...tokenize((c.keywords || []).join(" ")),
        ...tokenize(c.vendor || ""),
        ...tokenize((c.vendors || []).join(" ")),
      ];
      let score = 0;
      for (const t of intentTokens) {
        if (nameToks.includes(t)) score += 4;
        if (tagToks.includes(t)) score += 3;
        if (descToks.includes(t)) score += 1;
      }
      const tagsHit = tagToks.filter((t) => intentSet.has(t)).length;
      score += Math.min(tagsHit, 3);
      // Playbook boost: float this component to the front of the list.
      if (boostNames.has(c.name || "")) score += 100;
      return { c, score };
    });

  scored.sort((a, b) => b.score - a.score);
  const ranked = scored.map((x) => x.c);
  return topK != null ? ranked.slice(0, topK) : ranked;
}

// ── Search across README bodies ───────────────────────────────────────
//
// Two-stage: score against compact summaries → top-60 candidates → fetch
// their README bodies concurrently → re-rank by body content. Uses the
// module-level README cache so repeat searches are near-free.
export function countMatches(haystack: string, needles: string[]): number {
  const low = haystack.toLowerCase();
  let n = 0;
  for (const t of needles) {
    if (t.length < 2) continue;
    let idx = 0;
    while ((idx = low.indexOf(t, idx)) !== -1) {
      n += 1;
      idx += t.length;
    }
  }
  return n;
}

export function bestSnippet(body: string, needles: string[], radius = 180): string {
  const low = body.toLowerCase();
  let bestIdx = -1;
  for (const t of needles) {
    if (t.length < 2) continue;
    const i = low.indexOf(t);
    if (i !== -1 && (bestIdx === -1 || i < bestIdx)) bestIdx = i;
  }
  if (bestIdx === -1) return body.slice(0, radius * 2);
  const start = Math.max(0, bestIdx - radius);
  const end = Math.min(body.length, bestIdx + radius);
  return (start > 0 ? "… " : "") + body.slice(start, end).replace(/\s+/g, " ").trim() + (end < body.length ? " …" : "");
}

export async function searchComponentReadmes(
  components: ManifestComponent[],
  query: string,
  topN = 5,
): Promise<Array<{ component_name: string; category: string; snippet: string; score: number }>> {
  const tokens = tokenize(query);
  // Wider than the old cap (20) — this shortlist exists to bound the number
  // of README fetches (an I/O cost, not a model-context cost), so it can
  // afford to be generous now that the main catalog is no longer filtered.
  const shortlist = scoreCatalog(components, query, new Set(), 60);
  const bodies = await Promise.all(
    shortlist.map(async (c) => ({ c, body: await loadComponentReadme(c) })),
  );
  const scored = bodies
    .filter((b) => !b.body.startsWith("[error"))
    .map(({ c, body }) => ({
      component_name: c.name || "",
      category: c.category || "",
      score: countMatches(body, tokens),
      snippet: bestSnippet(body, tokens),
    }))
    .filter((r) => r.score > 0);
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, topN);
}
