import type { ManifestComponent } from "../types";

/** Distinct Simple Icons slugs — SaaS / data tools with a branded template. */
export function countDistinctBrandIntegrations(components: ManifestComponent[]): number {
  const brands = new Set<string>();
  for (const c of components) {
    const icon = c.icon?.trim();
    if (icon?.startsWith("si:")) {
      brands.add(icon.slice(3).toLowerCase());
    }
  }
  return brands.size;
}

/**
 * Rank components by "recency" — prefers explicit `first_added`, falls back
 * to `validation.last_validated`. Undated entries land last, alphabetized.
 *
 * The manifest is stored alphabetically by id, so the previous `.slice(-n)`
 * always returned the alphabetically-last entries (Yelp / YouTube / ...) —
 * this replaces that with an actual time-based sort.
 */
export function newestComponents(components: ManifestComponent[], n: number): ManifestComponent[] {
  if (n <= 0 || !components.length) return [];
  // New components are appended to the end of the manifest, so position is the reliable "newest" signal.
  // (validation.last_validated is not: a brand-new component has none yet and would sort last.)
  // A first_added date wins if a future manifest adds one; undated entries keep manifest order after them.
  const ranked = components.map((c, i) => {
    const t = c.first_added ? Date.parse(c.first_added) : NaN;
    return { c, i, t: Number.isFinite(t) ? t : -Infinity };
  });
  ranked.sort((a, b) => (b.t !== a.t ? (b.t > a.t ? 1 : -1) : b.i - a.i));
  return ranked.slice(0, n).map((x) => x.c);
}
