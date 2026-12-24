/**
 * The DCC Agent as an MCP server, at /api/mcp: Claude, ChatGPT, Cursor or any other MCP client looks things up in Eric's
 * component library, has its pipeline checked and gets a setup script, with its own model doing the thinking.
 *
 * Public and read-only, like the site: no sign-in, nothing stored, and no model is called here, so it costs nothing to answer.
 * One endpoint serves current clients (2026-07-28: every request names its version, no handshake) and earlier ones
 * (`initialize`). A tool that can't do what was asked answers with `isError` and what to change.
 */
import {
  compactLine,
  loadComponentReadme,
  loadComponentSchema,
  loadManifest,
  loadModelSchema,
  loadWalkthrough,
  loadWalkthroughsIndex,
  scoreCatalog,
  searchComponentReadmes,
  SKILL_RAW_BASE,
  type ManifestComponent,
} from "./_catalog.js";
import { checkAnswer } from "./_answerCheck.js";
import { buildScaffold } from "./_scaffold.js";

const MODERN = "2026-07-28";
const LEGACY = ["2025-11-25", "2025-06-18", "2025-03-26"];
const SUPPORTED = [MODERN, ...LEGACY];
const VERSION_KEY = "io.modelcontextprotocol/protocolVersion";
const TTL_MS = 300_000;
const MAX_BYTES = 1_000_000;
const INFO = { name: "dagster-components", title: "Dagster component library", version: "1.0.0" };

const INSTRUCTIONS = `Build Dagster pipelines from Eric's component library: 1,600+ ready-made components, each used from a short YAML file \
(defs.yaml).

Build first, ask later. Given a request, or notes from a call, produce the whole thing without asking questions: pick sensible defaults \
and list them at the end. Only a missing fact that changes the design is worth a question.

1. find_examples: a tested example of the same shape is the best start. read_guide("playbooks") says which components go together.
2. find_components for each stage (read, clean, combine, save, schedule), then get_component for its exact fields. Never guess a \
component or a field. Prefer one component that covers several stages. When nothing fits, use python_asset with the code inline and say so.
3. Write one defs.yaml per component, then check_pipeline with all of them. Fix what it reports and check again until it passes.
4. make_setup_script returns one script that creates the project, installs everything, asks for the secrets and checks it loads.

Secrets never go in YAML: use the component's *_env_var field or '{{ env.NAME }}'. Never make up a value only the user knows (a channel \
id, an account address): write "__ASK_SLACK_CHANNEL_ID__" and list it. A passing check means the project should load, not that it has \
run, so say that. If you can also run commands on the user's computer, run the script; if the user has Dagster Designer connected, build \
there instead, since it runs the pipeline too.`;

class ToolError extends Error {}
type Json = Record<string, unknown>;
type Tool = { title: string; description: string; properties: Json; required: string[]; run: (a: any) => Promise<unknown> };

const str = (description: string) => ({ type: "string", description });

async function component(id: string): Promise<ManifestComponent> {
  const { components } = await loadManifest();
  const hit = components.find((c) => c.id === id) ?? components.find((c) => c.name?.toLowerCase() === id.toLowerCase());
  if (hit) return hit;
  const near = components
    .map((c) => ({ id: c.id ?? "", score: alike(id.toLowerCase(), c.id ?? "") }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  throw new ToolError(`There is no component '${id}'. The closest names are ${near.map((c) => c.id).join(", ")}. find_components searches by what one does.`);
}

/** How much two names share, by their pairs of letters: 1 is the same name. */
function alike(a: string, b: string): number {
  const pairs = (s: string) => new Set(Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2)));
  const x = pairs(a);
  const y = pairs(b);
  let both = 0;
  for (const p of x) if (y.has(p)) both++;
  return (2 * both) / (x.size + y.size || 1);
}

async function fetchText(url: string): Promise<string | null> {
  const r = await fetch(url, { signal: AbortSignal.timeout(10_000) }).catch(() => null);
  return r?.ok ? r.text() : null;
}

// Nearly every component takes these. Named only, or they'd be most of what the caller has to read.
const COMMON =
  /^(owners|asset_tags|kinds|column_lineage|freshness_\w+|retry_policy_\w+|partition_\w+|dynamic_partition_name|backfill_policy\w*|include_preview_metadata|preview_rows|deps)$/;

const GUIDES: Record<string, string> = {
  playbooks: "which components go together for common builds",
  "design-rules": "choosing components, AI model names, storage, deploying to Dagster+",
  "writing-yaml": "fields that take lists of steps or several shapes",
  pitfalls: "mistakes that stop a project loading or break a run",
  "demo-workflow": "building a project by hand, start to finish",
  cli: "the dagster-component command",
};

type Example = { slug: string; title: string; about: string };
export function parseExamples(index: string): Example[] {
  const out = new Map<string, Example>();
  for (const line of index.split("\n")) {
    const m = line.match(/^\|\s*\*{0,2}\[(.+?)\]\(([\w./-]+?)(?:\/README)?\.md\)\*{0,2}\s*\|(.*)$/);
    if (!m || m[2].startsWith(".") || out.has(m[2])) continue;
    out.set(m[2], { slug: m[2], title: m[1].replace(/[`*]/g, ""), about: m[3].replace(/\|\s*$/, "").replace(/\s*\|\s*/g, " · ").trim().slice(0, 300) });
  }
  return [...out.values()];
}

type Part = { component_id: string; defs_yaml: string };
function parts(value: unknown): Part[] {
  if (!Array.isArray(value) || !value.length) throw new ToolError("components must be a list with at least one {component_id, defs_yaml}.");
  if (value.length > 60) throw new ToolError("That is more than 60 components. Split it up.");
  for (const p of value)
    if (typeof p?.component_id !== "string" || typeof p?.defs_yaml !== "string" || !p.defs_yaml.trim())
      throw new ToolError("Every item in components needs a component_id and its defs_yaml.");
  return value;
}

async function problemsIn(list: Part[], assumptions: string[]): Promise<string[]> {
  const found = await Promise.all(list.map((p) => component(p.component_id)));
  const byName = new Map(found.map((c) => [c.id as string, c]));
  return checkAnswer(
    { recommendations: list.map((p, i) => ({ component_name: found[i].id as string, defs_snippet: p.defs_yaml })), assumptions },
    async (name) => {
      const c = byName.get(name);
      return c ? loadComponentSchema(c) : null;
    },
    loadModelSchema,
  );
}

const PARTS = {
  type: "array",
  description: "Every component in the pipeline",
  items: {
    type: "object",
    properties: { component_id: str("From find_components"), defs_yaml: str("Its complete defs.yaml: type and attributes") },
    required: ["component_id", "defs_yaml"],
  },
};
const ASSUMPTIONS = {
  type: "array",
  items: { type: "string" },
  description: 'Defaults you picked and anything that already exists in the user\'s project. List each __ASK_ value in a line starting "Fill in before running:"',
};

const TOOLS: Record<string, Tool> = {
  find_components: {
    title: "Find components",
    description:
      "Search the library: read files, databases and apps; clean, join and total data; AI models and agents; checks; saving; messages; schedules and sensors. One stage per search works best.",
    properties: { query: str("What the stage should do, for example 'read csv file' or 'slack message'"), limit: { type: "integer", description: "How many (default 12)" } },
    required: ["query"],
    async run({ query, limit }) {
      const { components } = await loadManifest();
      const n = Math.max(1, Math.min(Number(limit) || 12, 40));
      const hits = scoreCatalog(components, query, new Set(), n);
      return `${hits.map(compactLine).join("\n")}\n\nThe id: is what get_component takes. These are the closest of ${components.length} components, so the later ones may not fit.`;
    },
  },
  search_readmes: {
    title: "Search inside the documentation",
    description: "Search the text of components' READMEs, for something no component's name or summary mentions, like 'rate limit' or 'incremental cursor'.",
    properties: { query: str("Keywords") },
    required: ["query"],
    async run({ query }) {
      const { components } = await loadManifest();
      const hits = await searchComponentReadmes(components, query, 6);
      return hits.length ? hits : "Nothing matched. Try fewer or different words.";
    },
  },
  get_component: {
    title: "Read a component's fields",
    description: "The fields a component takes, which are required, and a working example. Read this before writing its defs.yaml.",
    properties: {
      component_id: str("From find_components"),
      everything: { type: "boolean", description: "Also describe the fields nearly all components share (partitions, retries, owners)" },
    },
    required: ["component_id"],
    async run({ component_id, everything }) {
      const c = await component(component_id);
      const [schema, example] = await Promise.all([
        loadComponentSchema(c) as Promise<{ attributes?: Record<string, any>; error?: string; component_type?: string }>,
        c.example_url ? fetchText(c.example_url) : null,
      ]);
      const required: Json = {};
      const optional: Json = {};
      const shared: string[] = [];
      for (const [k, spec] of Object.entries(schema?.attributes ?? {})) {
        const { label: _l, required: isRequired, ...rest } = spec ?? {};
        for (const f of Object.keys(rest)) if (/^(ui:|x-)/.test(f) || rest[f] === null || rest[f] === "") delete rest[f];
        if (isRequired) required[k] = rest;
        else if (!everything && COMMON.test(k)) shared.push(k);
        else optional[k] = rest;
      }
      return {
        component_id: c.id,
        type: schema?.component_type ?? c.component_type,
        what_it_does: c.description,
        required_fields: required,
        optional_fields: optional,
        also_takes: shared.length ? shared.join(", ") : undefined,
        notes: c.agent_hints,
        example: example?.slice(0, 5000),
        problem: schema?.error,
      };
    },
  },
  get_readme: {
    title: "Read a component's documentation",
    description: "How a component works: sign-in options, gotchas, incremental loading, examples. For what its fields alone don't answer.",
    properties: { component_id: str("From find_components") },
    required: ["component_id"],
    run: async ({ component_id }) => loadComponentReadme(await component(component_id)),
  },
  find_examples: {
    title: "Find examples",
    description: "Search about 400 complete, tested example pipelines. Starting from one close to the request beats starting from nothing.",
    properties: { query: str("What the pipeline does, for example 'support tickets slack' or 'rag chatbot'") },
    required: ["query"],
    async run({ query }) {
      const all = parseExamples(await loadWalkthroughsIndex());
      const ranked = scoreCatalog(all.map((e) => ({ id: e.slug, name: `${e.title} ${e.slug.replace(/[_/-]/g, " ")}`, description: e.about })), query, new Set(), 8);
      return { examples: ranked.map((r) => all.find((e) => e.slug === r.id)), next: "Read one with get_example." };
    },
  },
  get_example: {
    title: "Read an example",
    description: "One example in full: its YAML, setup and expected output.",
    properties: { slug: str("From find_examples") },
    required: ["slug"],
    async run({ slug }) {
      if (!/^[\w-]+(\/[\w-]+)*$/.test(slug)) throw new ToolError("That isn't an example's slug. Use one from find_examples.");
      const text = await loadWalkthrough(slug);
      if (text.startsWith("[error")) throw new ToolError(`There is no example '${slug}'. Use a slug from find_examples.`);
      return text;
    },
  },
  read_guide: {
    title: "Read a guide",
    description: `How to build well with this library. ${Object.entries(GUIDES).map(([k, v]) => `${k}: ${v}`).join("; ")}. A long guide gives its list of sections first.`,
    properties: { guide: { type: "string", enum: Object.keys(GUIDES) }, section: str("Just this section") },
    required: ["guide"],
    async run({ guide, section }) {
      const text = await fetchText(`${SKILL_RAW_BASE}/reference/${guide}.md`);
      if (text === null) throw new ToolError("The guides couldn't be fetched right now. Carry on without.");
      if (!section && text.length <= 12_000) return text;
      const bits = text.split(/^##+ (.+)$/m);
      const sections = new Map<string, string>();
      for (let i = 1; i < bits.length - 1; i += 2) if (bits[i + 1].trim()) sections.set(bits[i].trim(), bits[i + 1].trim());
      if (!section) return { guide, sections: [...sections.keys()], next: "Call read_guide again with one of these as section." };
      const want = String(section).toLowerCase();
      const hit = [...sections.keys()].find((k) => k.toLowerCase() === want) ?? [...sections.keys()].find((k) => k.toLowerCase().includes(want));
      if (!hit) throw new ToolError(`There is no section '${section}'. Sections: ${[...sections.keys()].join("; ")}.`);
      return `## ${hit}\n\n${sections.get(hit)}`;
    },
  },
  check_pipeline: {
    title: "Check a pipeline",
    description:
      "Check every defs.yaml against the real components, and the pipeline as a whole: fields, types, required values, inputs nothing makes, jobs nothing defines. Returns what to fix.",
    properties: { components: PARTS, assumptions: ASSUMPTIONS },
    required: ["components"],
    async run({ components, assumptions }) {
      const problems = await problemsIn(parts(components), assumptions ?? []);
      if (problems.length) throw new ToolError(`These would stop the project loading, or leave it incomplete:\n- ${problems.join("\n- ")}`);
      return (
        "No problems found by this server's own check of the YAML. Nothing was installed or run and `dg check defs` was not run: the setup " +
        "script does that on the user's computer. Next: make_setup_script."
      );
    },
  },
  make_setup_script: {
    title: "Make a setup script",
    description: "One bash script that creates the project, installs what it needs, writes the YAML, asks for the secrets and checks it loads. Checks the pipeline first.",
    properties: {
      name: str("What the project is called"),
      summary: str("One line on what it does"),
      components: PARTS,
      assumptions: ASSUMPTIONS,
    },
    required: ["name", "components"],
    async run({ name, summary, components, assumptions }) {
      const list = parts(components);
      const problems = await problemsIn(list, assumptions ?? []);
      if (problems.length) throw new ToolError(`No script yet. Fix these first:\n- ${problems.join("\n- ")}`);
      const { components: manifest } = await loadManifest();
      const recs = await Promise.all(list.map(async (p) => {
        const c = await component(p.component_id);
        return { component_name: c.name ?? p.component_id, component_id: c.id, defs_snippet: p.defs_yaml };
      }));
      return buildScaffold({ projectName: name, intent: summary ?? name, summary, recommendations: recs, assumptions, manifest });
    },
  },
};

const LISTING = Object.entries(TOOLS).map(([name, t]) => ({
  name,
  title: t.title,
  description: t.description,
  inputSchema: { type: "object", properties: t.properties, required: t.required, additionalProperties: false },
  annotations: { title: t.title, readOnlyHint: true, destructiveHint: false, openWorldHint: false },
}));

function argumentProblems(tool: Tool, args: Json): string[] {
  const out = tool.required.filter((k) => args[k] === undefined || args[k] === null || args[k] === "").map((k) => `'${k}' is required`);
  for (const [k, v] of Object.entries(args)) {
    const spec = tool.properties[k] as { type: string; enum?: string[] } | undefined;
    if (!spec) out.push(`'${k}' isn't an argument here (it takes: ${Object.keys(tool.properties).join(", ")})`);
    else if (v === null || v === undefined) continue;
    else if (spec.type === "array" ? !Array.isArray(v) : spec.type === "integer" ? !Number.isInteger(v) : typeof v !== spec.type)
      out.push(`'${k}' must be ${/^[aeiou]/.test(spec.type) ? "an" : "a"} ${spec.type}`);
    else if (spec.enum && !spec.enum.includes(v as string)) out.push(`'${k}' must be one of ${spec.enum.join(", ")}`);
  }
  return out;
}

async function callTool(tool: Tool, args: Json) {
  const say = (text: string, isError = false) => ({ content: [{ type: "text", text }], isError });
  const wrong = argumentProblems(tool, args);
  if (wrong.length) return say(`${wrong.join("; ")}.`, true);
  try {
    const out = await tool.run(args);
    return say(typeof out === "string" ? out : JSON.stringify(out, null, 1));
  } catch (e) {
    if (e instanceof ToolError) return say(e.message, true);
    console.error("[mcp]", tool.title, e);
    return say(`${tool.title} didn't work just now (${e instanceof Error ? e.message : "unknown reason"}). Try again.`, true);
  }
}

type Reply = { status: number; body?: unknown };

/** The answer to one JSON-RPC message. Headers are lower-case, as Node gives them. */
export async function answer(msg: any, headers: Record<string, unknown>): Promise<Reply> {
  const fail = (id: unknown, code: number, message: string, status = 200, data?: unknown): Reply => ({
    status,
    body: { jsonrpc: "2.0", id: id ?? null, error: { code, message, ...(data ? { data } : {}) } },
  });
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || msg.jsonrpc !== "2.0" || typeof msg.method !== "string")
    return fail(null, -32600, "Expected a single JSON-RPC 2.0 request", 400);
  if (msg.id === undefined) return { status: 202 };
  const { id, method } = msg;
  const params = msg.params ?? {};
  if (typeof params !== "object" || Array.isArray(params)) return fail(id, -32602, "params must be an object", 400);

  const asked = params._meta?.[VERSION_KEY];
  const modern = asked !== undefined || method === "server/discover";
  if (modern) {
    const mismatch = (h: string, want: unknown) => fail(id, -32020, `${h} header '${headers[h.toLowerCase()] ?? ""}' doesn't match '${want ?? ""}'`, 400);
    if (!asked || headers["mcp-protocol-version"] !== asked) return mismatch("MCP-Protocol-Version", asked);
    if (asked !== MODERN) return fail(id, -32022, "Unsupported protocol version", 400, { supported: SUPPORTED, requested: asked });
    if (headers["mcp-method"] !== method) return mismatch("Mcp-Method", method);
    if (method === "tools/call" && headers["mcp-name"] !== params.name) return mismatch("Mcp-Name", params.name);
  }
  const ok = (result: Json): Reply => ({
    status: 200,
    body: { jsonrpc: "2.0", id, result: modern ? { resultType: "complete", ...result, _meta: { "io.modelcontextprotocol/serverInfo": INFO } } : result },
  });
  const cache = modern ? { ttlMs: TTL_MS, cacheScope: "public" } : {};

  switch (method) {
    case "initialize":
      return ok({
        protocolVersion: LEGACY.includes(params.protocolVersion) ? params.protocolVersion : LEGACY[0],
        capabilities: { tools: {} },
        serverInfo: INFO,
        instructions: INSTRUCTIONS,
      });
    case "server/discover":
      return ok({ supportedVersions: SUPPORTED, capabilities: { tools: {} }, instructions: INSTRUCTIONS, ...cache });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: LISTING, ...cache });
    case "tools/call": {
      const tool = Object.hasOwn(TOOLS, params.name ?? "") ? TOOLS[params.name] : undefined;
      if (!tool) return fail(id, -32602, `There is no tool called '${params.name}'`);
      const args = params.arguments ?? {};
      if (typeof args !== "object" || Array.isArray(args)) return fail(id, -32602, "arguments must be an object");
      return ok(await callTool(tool, args));
    }
    default:
      return fail(id, -32601, `Method not found: ${method}`, modern ? 404 : 200);
  }
}

export default async function handler(req: any, res: any) {
  // Public, read-only and without sign-in, so any page may use it.
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type, Accept, MCP-Protocol-Version, Mcp-Method, Mcp-Name, Mcp-Session-Id");
  res.setHeader("Cache-Control", "no-store");
  if (req.method === "OPTIONS") return res.status(204).end();
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST, OPTIONS");
    return res.status(405).json({ error: "This is an MCP endpoint. Add its address to an AI app that supports MCP." });
  }
  let body: unknown;
  try {
    body = typeof req.body === "string" ? JSON.parse(req.body) : req.body; // Vercel throws here on malformed JSON
  } catch {
    return res.status(400).json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "The request body isn't valid JSON" } });
  }
  if (JSON.stringify(body ?? null).length > MAX_BYTES)
    return res.status(413).json({ jsonrpc: "2.0", id: null, error: { code: -32600, message: "The request is over 1 MB" } });
  const reply = await answer(body, req.headers);
  return reply.body === undefined ? res.status(reply.status).end() : res.status(reply.status).json(reply.body);
}
