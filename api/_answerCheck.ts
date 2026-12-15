/**
 * Checks a final DCC-agent answer the way `dg check defs` would, before the user sees it, so the agent
 * can repair it in the same request. Found by running the agent's answers end to end: YAML that doesn't
 * parse, required schema fields left out, placeholders left in, and components that read an asset or
 * resource no recommended component creates (the agent dropped the producer to stay small).
 *
 * Pure apart from `loadSchema`; a file starting with "_" in api/ is not deployed as a route.
 */
import { isMap, isPair, isScalar, parseAllDocuments, visit } from "yaml";

export type CheckedRec = { component_name: string; defs_snippet?: string | null };
export type CheckedAnswer = {
  recommendations?: CheckedRec[] | null;
  clarifying_questions?: unknown[] | null;
  assumptions?: unknown;
};
type SchemaAttr = { required?: boolean; default?: unknown };

/** Real fields that schema.json leaves out because they are pydantic aliases (counted across every example.yaml). */
const ALIASED_FIELDS = new Set(["model", "schema", "workspace", "project", "exclude", "on_materialize"]);

const PLACEHOLDER = /__[A-Z][A-Z0-9_]*__|<placeholder[^>]*>|\bTODO\b|\bCHANGEME\b/;

function walk(v: unknown, visit: (key: string, value: unknown) => void) {
  if (Array.isArray(v)) v.forEach((x) => walk(x, visit));
  else if (v && typeof v === "object") {
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      visit(k, x);
      walk(x, visit);
    }
  }
}

const strings = (v: unknown): string[] =>
  typeof v === "string" ? [v] : Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];

/** A snippet may bundle several components ("---" documents); schema-check only those of the recommended type. */
const typeTail = (t: unknown) => (typeof t === "string" ? t.split(".").pop() ?? "" : "");

export async function checkAnswer(
  answer: CheckedAnswer,
  loadSchema: (componentName: string) => Promise<unknown>,
): Promise<string[]> {
  // A draft that asks clarifying questions may hold <placeholder: ...> values on purpose.
  if (answer.clarifying_questions && answer.clarifying_questions.length) return [];
  const problems: string[] = [];
  const produced = new Set<string>();
  const resources = new Set<string>();
  const assetRefs: { name: string; key: string }[] = [];
  const resourceRefs: { name: string; key: string }[] = [];

  for (const rec of answer.recommendations ?? []) {
    const snippet = rec.defs_snippet ?? "";
    if (!snippet.trim()) continue;
    const name = rec.component_name;
    const docs = parseAllDocuments(snippet);
    const list = Array.isArray(docs) ? docs : [docs];
    const parsed: Record<string, unknown>[] = [];
    for (const d of list) {
      if (d.errors.length) {
        problems.push(`${name}: defs_snippet is not valid YAML (${d.errors[0].message.split("\n")[0]}). ` +
          "Quote any value that contains ': ' or starts with a special character.");
        continue;
      }
      // A flow mapping ({name: x, label: a, b}) splits an unquoted value at its commas: the yaml package reads the
      // pieces as extra keys with no value, while Dagster's PyYAML loader rejects or misreads them. Flag those keys.
      const split: string[] = [];
      visit(d, {
        Map(_, map) {
          if (!isMap(map) || !map.flow) return;
          for (const it of map.items) {
            if (isPair(it) && (it.value === null || it.value === undefined) && isScalar(it.key)) split.push(String(it.key.value));
          }
        },
      });
      if (split.length) {
        problems.push(`${name}: a value inside { } has an unquoted comma, so it was split into stray keys (${split.slice(0, 3).map((k) => JSON.stringify(k)).join(", ")}). ` +
          "Quote any value inside { } that contains a comma, a colon, a ? or a #, e.g. label: 'Project (zip, up to 4 MB)'.");
      }
      const js = d.toJS();
      if (js && typeof js === "object") parsed.push(js as Record<string, unknown>);
    }
    const m = snippet.match(PLACEHOLDER);
    if (m) problems.push(`${name}: replace the placeholder "${m[0]}" with a real value (or a sensible default).`);

    let schemaAttrs: Record<string, SchemaAttr> | null = null;
    try {
      const s = (await loadSchema(name)) as { attributes?: Record<string, SchemaAttr> } | null;
      schemaAttrs = s && typeof s === "object" && s.attributes && typeof s.attributes === "object" ? s.attributes : null;
    } catch {
      schemaAttrs = null;
    }
    // The recommended component's class: the first document's type.
    const ownType = typeTail(parsed[0]?.type);
    for (const doc of parsed) {
      const attrs = (doc.attributes ?? null) as Record<string, unknown> | null;
      if (!attrs || typeof attrs !== "object") continue;
      if (schemaAttrs && (!doc.type || typeTail(doc.type) === ownType)) {
        const missing = Object.entries(schemaAttrs)
          .filter(([k, a]) => a && a.required === true && a.default === undefined && !(k in attrs))
          .map(([k]) => k);
        if (missing.length) problems.push(`${name}: missing required field(s) ${missing.join(", ")}.`);
        // A field the schema doesn't have fails `dg check defs` (components reject unknown keys). Schemas leave
        // out pydantic-aliased fields, so those names pass, and so does one the agent vouches for in assumptions.
        const known = Object.keys(schemaAttrs);
        const said = JSON.stringify(answer.assumptions ?? "");
        const unknown = known.length
          ? Object.keys(attrs).filter((k) => !(k in schemaAttrs!) && !ALIASED_FIELDS.has(k) && !said.includes(k))
          : [];
        if (unknown.length) {
          problems.push(`${name}: ${unknown.map((k) => JSON.stringify(k)).join(", ")} ${unknown.length === 1 ? "is not a field" : "are not fields"} ` +
            "in this component's schema, so `dg check defs` would reject it. Remove it or use the schema's field name. " +
            "If it is a real field the schema omits (an alias), name it in assumptions.");
        }
      }
      for (const n of strings(attrs.asset_name)) produced.add(n);
      const prefixes = strings(attrs.asset_name_prefix);
      walk(attrs, (k, v) => {
        if (k === "id" || k === "name") for (const id of strings(v)) for (const p of prefixes) produced.add(`${p}_${id}`);
        if (k === "resource_key" || k === "mcp_server_resource_key") strings(v).forEach((r) => resources.add(r));
        if (k === "server_resource_key") strings(v).forEach((r) => resourceRefs.push({ name, key: r }));
        if (k.endsWith("asset_key") || k === "deps") strings(v).forEach((r) => assetRefs.push({ name, key: r }));
      });
      for (const p of prefixes) produced.add(`${p}_outcome`);
    }
  }

  const said = JSON.stringify(answer.assumptions ?? "");
  const norm = (k: string) => k.replace(/^\/+|\/+$/g, "");
  for (const r of assetRefs) {
    const key = norm(r.key);
    if (!key || produced.has(key) || said.includes(key)) continue;
    problems.push(`${r.name} reads asset "${key}", but no recommended component creates it. Add the component that ` +
      `produces it (more than 5 components is fine when the pipeline needs them), or, if it already exists in the user's ` +
      `project, say so in assumptions.`);
  }
  for (const r of resourceRefs) {
    if (resources.has(r.key) || said.includes(r.key)) continue;
    problems.push(`${r.name} uses resource "${r.key}", but no recommended component defines it. Add the component that ` +
      `provides it (e.g. its MCP server component) or say in assumptions where it comes from.`);
  }
  return [...new Set(problems)];
}
