/**
 * Checks a final DCC-agent answer the way `dg check defs` would, before the user sees it, so the agent
 * can repair it in the same request. Found by running the agent's answers end to end: YAML that doesn't
 * parse, required schema fields left out, placeholders left in, and components that read an asset or
 * resource no recommended component creates (the agent dropped the producer to stay small).
 *
 * Pure apart from `loadSchema`; a file starting with "_" in api/ is not deployed as a route.
 */
import { isMap, isPair, isScalar, parseAllDocuments, visit } from "yaml";
import Ajv2020 from "ajv/dist/2020.js";

/** The JSON schema `dg check defs` validates a component's attributes against (library_snapshot.json), by class name. */
export type LoadModelSchema = (className: string) => Promise<Record<string, unknown> | null>;

const ajv = new (Ajv2020 as any)({ strict: false, allErrors: false, validateFormats: false });
const validators = new Map<string, ((v: unknown) => boolean) & { errors?: any[] | null }>();

function valueAt(root: unknown, pointer: string): unknown {
  let cur: any = root;
  for (const part of pointer.split("/").slice(1)) {
    if (cur == null) return undefined;
    cur = cur[part.replace(/~1/g, "/").replace(/~0/g, "~")];
  }
  return cur;
}

/** Schema errors dg would raise, minus ones on {{ env.X }}-style template strings (resolved at load time). */
function compileFor(id: string, schema: Record<string, unknown>) {
  let v = validators.get(id);
  if (!v) {
    try {
      v = ajv.compile({ ...schema, $id: `dcc:${id}` });
    } catch {
      return null;
    }
    validators.set(id, v!);
  }
  return v!;
}

const allowsOnlyString = (prop: any): boolean => {
  if (!prop || typeof prop !== "object") return false;
  const types = new Set<string>();
  const add = (p: any) => {
    if (!p) return;
    if (typeof p.type === "string") types.add(p.type);
    if (Array.isArray(p.type)) p.type.forEach((t: string) => types.add(t));
    (p.anyOf ?? p.oneOf ?? []).forEach(add);
  };
  add(prop);
  return types.has("string") && !types.has("integer") && !types.has("number");
};

async function schemaErrors(className: string, attrs: Record<string, unknown>, load: LoadModelSchema): Promise<string[]> {
  const schema = await load(className).catch(() => null);
  if (!schema) return [];
  const out: string[] = [];
  // Dagster resolves YAML values through its template engine, which turns a quoted "1" into the number 1,
  // so a string-only field fails with a value that looks like a number.
  const props = (schema.properties ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(attrs)) {
    if (typeof v === "string" && /^-?\d+(\.\d+)?$/.test(v.trim()) && allowsOnlyString(props[k])) {
      out.push(`${k}: "${v}" reaches the component as a number (Dagster's template resolution); use a non-numeric value such as "v${v}"`);
    }
  }
  const validate = compileFor(className, schema);
  if (!validate || validate(attrs)) return out;
  // A list of steps picks each item's shape by its `op`; validate an item against the shape its op names,
  // so the message describes that shape instead of the first alternative tried.
  const defs = (schema.$defs ?? {}) as Record<string, any>;
  const byOp = new Map<string, string>();
  for (const [name, d] of Object.entries(defs)) {
    const c = d?.properties?.op?.const ?? (Array.isArray(d?.properties?.op?.enum) && d.properties.op.enum.length === 1 ? d.properties.op.enum[0] : undefined);
    if (typeof c === "string") byOp.set(c, name);
  }
  if (byOp.size) {
    const seen = new Set<string>();
    for (const e of validate.errors ?? []) {
      const m = /^(.*\/\d+)(\/|$)/.exec(e.instancePath || "");
      if (!m || seen.has(m[1])) continue;
      const item = valueAt(attrs, m[1]) as Record<string, unknown> | undefined;
      const def = item && typeof item.op === "string" ? byOp.get(item.op) : undefined;
      if (!def) continue;
      seen.add(m[1]);
      const sub = compileFor(`${className}__${def}`, { $ref: `#/$defs/${def}`, $defs: defs });
      if (!sub || sub(item)) continue;
      const hinted = new Set<string>();
      for (const se of sub.errors ?? []) {
        const at = valueAt(item, se.instancePath);
        if (typeof at === "string" && at.includes("{{")) continue;
        // anyOf [shape, null] reports "must be null" and "must match a schema in anyOf" too: noise.
        if (se.keyword === "anyOf" || (se.keyword === "type" && se.params?.type === "null")) continue;
        const defName = /#\/\$defs\/([^/]+)\//.exec(se.schemaPath || "")?.[1];
        const hint = defName && defName !== def && !hinted.has(defName) && typeof defs[defName]?.description === "string"
          ? ` (expected: ${String(defs[defName].description).slice(0, 180)})` : "";
        if (hint) hinted.add(defName!);
        const where = `${m[1].slice(1).replace(/\//g, ".")}${se.instancePath.replace(/\//g, ".")}`;
        out.push(se.keyword === "additionalProperties"
          ? `${where} (op ${item.op}): "${se.params?.additionalProperty}" is not a field of this step`
          : `${where} (op ${item.op}): ${se.message}${se.params?.allowedValues ? ` ${JSON.stringify(se.params.allowedValues)}` : ""}${hint}`);
        if (out.length >= 3) return out;
      }
    }
    if (seen.size) return out;
  }
  for (const e of validate.errors ?? []) {
    const at = valueAt(attrs, e.instancePath);
    if (typeof at === "string" && at.includes("{{")) continue;
    const where = e.instancePath ? e.instancePath.slice(1).replace(/\//g, ".") : "attributes";
    if (e.keyword === "additionalProperties") out.push(`${where}: "${e.params?.additionalProperty}" is not allowed here`);
    else if (e.keyword === "anyOf" || e.keyword === "oneOf") out.push(`${where}: matches none of the allowed shapes (check each field against the schema)`);
    else out.push(`${where}: ${e.message}${e.params?.allowedValues ? ` ${JSON.stringify(e.params.allowedValues)}` : ""}`);
    if (out.length >= 3) break;
  }
  return out;
}

export type CheckedRec = { component_name: string; defs_snippet?: string | null };
export type CheckedAnswer = {
  recommendations?: CheckedRec[] | null;
  clarifying_questions?: unknown[] | null;
  assumptions?: unknown;
};
type SchemaAttr = { required?: boolean; default?: unknown };

/** Real fields that schema.json leaves out because they are pydantic aliases (counted across every example.yaml). */
const ALIASED_FIELDS = new Set(["model", "schema", "workspace", "project", "exclude", "on_materialize"]);

// `__ASK_<NAME>__` is the deliberate token for a value only the user knows (the setup script asks for it);
// any other `__X__`, TODO or CHANGEME is a placeholder left in by mistake.
const PLACEHOLDER = /__(?!ASK_)[A-Z][A-Z0-9_]*__|<placeholder[^>]*>|\bTODO\b|\bCHANGEME\b/;
const ASK_TOKEN = /__ASK_[A-Z0-9_]+__/g;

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
  loadModelSchema?: LoadModelSchema,
): Promise<string[]> {
  // A draft that asks clarifying questions may hold <placeholder: ...> values on purpose.
  if (answer.clarifying_questions && answer.clarifying_questions.length) return [];
  const problems: string[] = [];
  const produced = new Set<string>();
  const resources = new Set<string>();
  const assetRefs: { name: string; key: string }[] = [];
  const resourceRefs: { name: string; key: string }[] = [];
  const checkNames = new Map<string, string>(); // "asset::check" -> component
  const said = JSON.stringify(answer.assumptions ?? "");
  // An assumption that names a missing piece excuses it (it exists in the user's project), except when it says the
  // piece is hand-written or left for the user to write: the generated project then can't load.
  const exists = (name: string) => {
    const hits = (answer.assumptions ?? []).filter((a) => typeof a === "string" && a.includes(name));
    return hits.length > 0 && !hits.some((a) => /hand-?written|you (write|implement|add)|write (it|them|this)? ?yourself|custom asset|to scaffold|not a registry component/i.test(a));
  };
  const jobsDefined = new Set<string>();
  const multiAsset = new Set<string>(); // asset_name of components that emit <asset_name>_<step> assets
  const jobRefs: { name: string; key: string }[] = [];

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
    // PyYAML (YAML 1.1), which Dagster uses, reads these bare keys as booleans: `on:` becomes `True:`.
    const boolKey = snippet.match(/^\s*-?\s*(on|off|yes|no|y|n|true|false)\s*:/im);
    if (boolKey) problems.push(`${name}: the key ${boolKey[1]}: is read as a boolean by Dagster's YAML loader (YAML 1.1). Quote it: '${boolKey[1]}':`);
    // post_processing templates, found by running the agent's answers through `dg check defs`.
    if (/\{\{[^}]*\bautomation_condition\.[a-z_]+\(/.test(snippet))
      problems.push(`${name}: write automation conditions as {{ dg.AutomationCondition.eager() }} (dg.AutomationCondition.on_cron('0 6 * * *'), .on_missing(), ...). The bare automation_condition.* shortcut is deprecated and lacks most conditions (on_missing fails to load).`);
    if (/\{\{[^}]*\s&\s[^}]*\}\}/.test(snippet))
      problems.push(`${name}: Dagster's YAML templates can't parse & inside {{ }}. Combine conditions with .__and__(...), e.g. {{ dg.AutomationCondition.eager().__and__(dg.AutomationCondition.all_deps_blocking_checks_passed()) }}.`);
    if (/^\s*freshness_policy:\s*\n\s+\w+:/m.test(snippet))
      problems.push(`${name}: freshness_policy under post_processing is a template string, not a mapping: freshness_policy: "{{ dg.FreshnessPolicy.cron(deadline_cron='0 8 * * *', lower_bound_delta=datetime.timedelta(hours=24), timezone='UTC') }}" (or dg.FreshnessPolicy.time_window(fail_window=datetime.timedelta(hours=6))).`);
    if (/^\s*-?\s*target:\s*["']?key:/m.test(snippet) && /post_processing:/.test(snippet))
      problems.push(`${name}: in post_processing use target: "*" (this component's own assets). A target: "key:..." selection is resolved without the rest of the project and fails to load when the asset reads an upstream asset.`);
    if (/\{\{[^}]*__ASK_[A-Z0-9_]+__[^}]*\}\}/.test(snippet))
      problems.push(`${name}: don't put an __ASK_ token inside a {{ }} template; use a sensible default there (timezone 'UTC', or the zone the user named) and mention it in assumptions.`);
    const m = snippet.match(PLACEHOLDER);
    if (m) problems.push(`${name}: replace the placeholder "${m[0]}" with a real value (or a sensible default).`);
    for (const tok of new Set(snippet.match(ASK_TOKEN) ?? [])) {
      if (!said.includes(tok)) problems.push(`${name}: list ${tok} in the assumptions bullet that starts "Fill in before running:", with what it is and where to find it.`);
      if (new RegExp(`:\\s*${tok}\\b`).test(snippet)) problems.push(`${name}: quote the token: "${tok}".`);
    }

    let schemaAttrs: Record<string, SchemaAttr> | null = null;
    let componentType: string | null = null;
    try {
      const s = (await loadSchema(name)) as { attributes?: Record<string, SchemaAttr>; component_type?: unknown } | null;
      schemaAttrs = s && typeof s === "object" && s.attributes && typeof s.attributes === "object" ? s.attributes : null;
      componentType = s && typeof s.component_type === "string" ? s.component_type : null;
    } catch {
      schemaAttrs = null;
    }
    // A guessed class name (EnhancedDataQualityChecksComponent for EnhancedDataQualityChecks, wrong casing) fails to load.
    if (componentType) {
      const want = typeTail(componentType);
      const norm = (t: string) => t.toLowerCase().replace(/component$/, "");
      const near = parsed.map((d) => typeTail(d.type)).find((t) => t && t !== want && norm(t) === norm(want));
      if (near && !parsed.some((d) => typeTail(d.type) === want))
        problems.push(`${name}: type: ${near} doesn't exist; use type: ${componentType} (copy it from the schema's component_type).`);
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
        const unknown = known.length
          ? Object.keys(attrs).filter((k) => !(k in schemaAttrs!) && !ALIASED_FIELDS.has(k) && !said.includes(k))
          : [];
        if (unknown.length) {
          problems.push(`${name}: ${unknown.map((k) => JSON.stringify(k)).join(", ")} ${unknown.length === 1 ? "is not a field" : "are not fields"} ` +
            "in this component's schema, so `dg check defs` would reject it. Remove it or use the schema's field name. " +
            "If it is a real field the schema omits (an alias), name it in assumptions.");
        }
      }
      if (loadModelSchema && typeof doc.type === "string") {
        for (const e of await schemaErrors(typeTail(doc.type), attrs, loadModelSchema)) {
          problems.push(`${name}: \`dg check defs\` would reject this YAML: ${e}.`);
        }
      }
      // Dagster renders string fields with Jinja: {{ / {% / {# in inline code (an f-string building GraphQL) is a
      // TemplateSyntaxError at load. {% raw %}...{% endraw %} and {{ '{{' }} are the escapes that load.
      walk(attrs, (k, v) => {
        if (k !== "code" || typeof v !== "string") return;
        const bare = v.replace(/\{%-?\s*raw\s*-?%\}[\s\S]*?\{%-?\s*endraw\s*-?%\}/g, "").replace(/\{\{\s*(['"])[{}%#]+\1\s*\}\}/g, "");
        if (/\{\{|\{%|\{#/.test(bare))
          problems.push(`${name}: code: contains {{, {% or {#, which Dagster's Jinja rendering rejects at load. Wrap the code in {% raw %} ... {% endraw %}, or write each literal {{ as {{ '{{' }}.`);
      });
      // Code the answer doesn't ship: a module outside the registry package can't be imported.
      walk(attrs, (k, v) => {
        if (!/(^|_)module$/.test(k) && k !== "callable_path") return;
        for (const mod of strings(v)) {
          if (!mod.startsWith("dagster_community_components") && !said.includes(mod.split(/[.:]/)[0])) {
            problems.push(`${name}: ${k}: ${mod} points at Python code that doesn't exist in a fresh project. Use a registry ` +
              `component for that step, or python_asset with the code inline in its \`code\` field; or say in assumptions that ` +
              `the user writes ${mod}.`);
          }
        }
      });
      // Dagster tag values allow only letters, digits, '_', '-', '.' (63 chars); a model id like anthropic/x fails at load.
      for (const tk of Object.keys(attrs).filter((k) => /(^|_)tags$/.test(k))) {
        const tags = attrs[tk];
        if (!tags || typeof tags !== "object" || Array.isArray(tags)) continue;
        for (const [tkey, tval] of Object.entries(tags as Record<string, unknown>)) {
          if (typeof tval === "string" && !tval.includes("{{") && !/^[A-Za-z0-9_.-]{0,63}$/.test(tval)) {
            problems.push(`${name}: ${tk}.${tkey}: "${tval}" isn't a valid Dagster tag value (letters, digits, _ - . only, up to 63 characters). Drop the tag or use e.g. "${tval.replace(/[^A-Za-z0-9_.-]+/g, "_").slice(0, 63)}".`);
          }
        }
      }
      // dbt project components need project (or dbt_cloud_workspace for dbt Cloud); the JSON schema allows null because of
      // the Cloud mode, so neither schema check catches it, and pydantic then fails `dg check defs` with "Field required".
      // Without project: the scaffold also writes no starter dbt project.
      if (/^(Enriched)?Dbt(Project)?Component$/.test(typeTail(doc.type)) && attrs.project == null && attrs.dbt_cloud_workspace == null) {
        problems.push(`${name}: missing project, so \`dg check defs\` fails with "Field required". Set project: '{{ project_root }}/dbt' ` +
          "(the setup script writes a starter dbt project there; say in assumptions the user replaces it with theirs), " +
          "or dbt_cloud_workspace for dbt Cloud.");
      }
      if (attrs.partition_type && attrs.partition_dimensions) {
        problems.push(`${name}: set partition_type (one axis) or partition_dimensions (several axes), not both.`);
      }
      if (/AutomationConditionApplicator/.test(typeTail(doc.type))) {
        problems.push(`${name}: automation_condition_applicator does nothing from YAML alone (it needs Python that applies it to the Definitions), so the project fails to load. Use each component's automation_condition field, or a schedule/sensor component.`);
      }
      // Jobs: a *Job* component defines job_name; other components (sensors, schedules) reference one.
      const isJob = /Job/.test(typeTail(doc.type));
      for (const jk of ["job_name", "existing_job_name", "target_job_name"]) {
        for (const j of strings(attrs[jk])) (isJob && jk === "job_name" ? jobsDefined.add(j) : jobRefs.push({ name, key: j }));
      }
      // Jobs and schedules resolve their asset selection at load time; sensors only watch, so they're left out.
      const selKeys = /Job|Schedule/.test(typeTail(doc.type)) ? ["asset_keys", "gated_asset_keys", "asset_selection"] : ["gated_asset_keys"];
      for (const jk of selKeys) {
        for (const r of strings(attrs[jk])) if (/^[A-Za-z0-9_/]+$/.test(r)) assetRefs.push({ name, key: r });
      }
      if (attrs.inputs && typeof attrs.inputs === "object" && !Array.isArray(attrs.inputs)) {
        for (const r of Object.values(attrs.inputs as Record<string, unknown>)) for (const k of strings(r)) assetRefs.push({ name, key: k });
      }
      const steps = Array.isArray(attrs.steps) ? (attrs.steps as Record<string, unknown>[]) : [];
      const partitioned = /partition/i.test(JSON.stringify(attrs));
      for (const st of steps) {
        if (!st || typeof st !== "object") continue;
        if (st.op === "map" && typeof st.prompt_template === "string" && st.prompt_template.includes("{text}")) {
          problems.push(`${name}: step ${st.id} (map) reads {text}, the whole source; a map step's placeholder for the current item is {item}.`);
        }
        if (st.op === "approve" && partitioned && typeof st.key === "string" && !st.key.includes("{")) {
          problems.push(`${name}: approve step ${st.id} uses the fixed key "${st.key}", so one approval would clear every partition. Include {partition_key} in key, or leave key out.`);
        }
      }
      if (/Check/.test(typeTail(doc.type))) {
        const asset = strings(attrs.asset_key ?? attrs.asset_name ?? attrs.target_asset)[0] ?? "";
        const check = strings(attrs.check_name ?? attrs.name)[0] ?? typeTail(doc.type);
        const k = `${asset}::${check}`;
        if (asset && checkNames.has(k)) problems.push(`${name}: a second check named "${check}" on asset "${asset}" (also in ${checkNames.get(k)}); give each check its own check_name or name.`);
        else if (asset) checkNames.set(k, name);
      }
      for (const n of strings(attrs.asset_name)) produced.add(n);
      if (/Pipeline|Builder/.test(typeTail(doc.type))) for (const n of strings(attrs.asset_name)) multiAsset.add(n);
      const isCheckpoint = /^Checkpoint(Component)?$/.test(typeTail(doc.type));
      // checkpoint (assets/ai/checkpoint) builds two assets from asset_name: <asset_name>_artifact and <asset_name>_accepted.
      if (isCheckpoint) for (const n of strings(attrs.asset_name)) { produced.add(`${n}_artifact`); produced.add(`${n}_accepted`); }
      if (isCheckpoint && !strings(attrs.gated_asset_keys).length && !strings(attrs.gated_asset_key).length) {
        problems.push(`${name}: checkpoint needs at least one asset in gated_asset_keys (the agent asset(s) whose artifacts it gates); without one the project fails to load.`);
      }
      const isCheck = /Check|Sensor/.test(typeTail(doc.type));
      if (!isCheck) for (const n of strings(attrs.asset_key)) produced.add(n);
      const prefixes = strings(attrs.asset_name_prefix);
      walk(attrs, (k, v) => {
        if (k === "id" || k === "name") for (const id of strings(v)) for (const p of prefixes) produced.add(`${p}_${id}`);
        if (k === "resource_key" || k === "mcp_server_resource_key") strings(v).forEach((r) => resources.add(r));
        if (k === "server_resource_key") strings(v).forEach((r) => resourceRefs.push({ name, key: r }));
        if ((k.endsWith("asset_key") && !(k === "asset_key" && !isCheck && v === attrs.asset_key)) || k === "deps") strings(v).forEach((r) => assetRefs.push({ name, key: r }));
      });
      for (const p of prefixes) produced.add(`${p}_outcome`);
    }
  }

  const norm = (k: string) => k.replace(/^\/+|\/+$/g, "");
  for (const r of assetRefs) {
    const key = norm(r.key);
    // Multi-asset components name their assets <asset_name>_<step> (context_engineering_pipeline's docs_kb_chunks).
    if (!key || produced.has(key) || [...multiAsset].some((p) => key.startsWith(`${p}_`)) || exists(key)) continue;
    problems.push(`${r.name} reads asset "${key}", but no recommended component creates it, so the project won't load. Add the ` +
      `component that produces it (more than 5 components is fine when the pipeline needs them); for custom logic use ` +
      `python_asset with the code inline. Only if it already exists in the user's project, say so in assumptions.`);
  }
  for (const r of jobRefs) {
    if (jobsDefined.has(r.key) || exists(r.key)) continue;
    problems.push(`${r.name} targets job "${r.key}", but no recommended component defines it (add an asset_job with that job_name), so the project won't load.`);
  }
  for (const r of resourceRefs) {
    if (resources.has(r.key) || said.includes(r.key)) continue;
    problems.push(`${r.name} uses resource "${r.key}", but no recommended component defines it. Add the component that ` +
      `provides it (e.g. its MCP server component) or say in assumptions where it comes from.`);
  }
  return [...new Set(problems)];
}
