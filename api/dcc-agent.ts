/**
 * DCC Agent — Vercel serverless endpoint.
 *
 * POST /api/dcc-agent
 * Body: { intent: string, options?: { include_shell_script?: boolean } }
 *
 * Multi-turn tool-use loop:
 *
 *   1. Server sends Claude the FULL component catalog (every entry,
 *      not a lossy keyword-filtered subset) in a fixed, intent-
 *      independent order — never reordered or truncated per query, so
 *      the block stays byte-identical across requests and caches
 *      across users, not just within one conversation (see "Prompt
 *      caching" below). Matched playbooks still surface as a short,
 *      per-query hint pointing Claude at specific components by name.
 *   2. Claude gets the full catalog + optional playbook hint and
 *      can call `fetch_component_schema(name)` to drill into any
 *      component's real schema (so defs.yaml uses actual field names,
 *      not hallucinated ones).
 *   3. When Claude has enough context it calls `answer(...)` with the
 *      final recommendations + defs snippets + optional shell script.
 *
 * Prompt caching: the system prompt and the static catalog/walkthroughs/
 * official-integrations block are identical across every request
 * (they don't depend on `intent`), so both get an explicit `cache_control`
 * breakpoint — the first request in any 5-minute window pays full price,
 * every request after it (across ALL users, not just one conversation)
 * reads that block at ~1/10th the cost. The growing tool-loop tail within
 * one request is covered by top-level automatic caching. Only the
 * `Intent: ...` line and per-query playbook hints sit after the last
 * breakpoint.
 *
 * Env vars:
 *   ANTHROPIC_API_KEY   — required, server-side only
 *   DCC_AGENT_MODEL     — optional override; default claude-sonnet-5-5
 */
import { buildScaffold } from "./_scaffold.js";
import { checkAnswer } from "./_answerCheck.js";
import Anthropic from "@anthropic-ai/sdk";

// ── Manifest + docs cache ─────────────────────────────────────────────
const RAW_BASE =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main";
const MANIFEST_URL = `${RAW_BASE}/manifest.json`;

// Walkthroughs live in a separate repo (dagster-community-components-cli).
// Small index (~30k tokens) is inlined in the prompt; individual walkthrough
// files are fetched on demand via the fetch_walkthrough tool.
const WALKTHROUGHS_RAW_BASE =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-community-components-cli/main/examples";
const WALKTHROUGHS_INDEX_URL = `${WALKTHROUGHS_RAW_BASE}/README.md`;

// The dagster-community-components Claude Code skill (same repo, published
// for Claude Code / Claude.ai use) is plain markdown — no scripts — so it's
// just as fetchable here. SKILL.md itself (short: hard rules + CLI quick
// reference + decision table) is inlined in the static prompt; its deeper
// reference/*.md topic files are fetched on demand via fetch_skill_reference,
// mirroring fetch_walkthrough.
const SKILL_RAW_BASE =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-community-components-cli/main/skills/dagster-community-components";
const SKILL_MD_URL = `${SKILL_RAW_BASE}/SKILL.md`;
const SKILL_REFERENCE_TOPICS = ["catalog", "cli", "writing-yaml", "demo-workflow"] as const;
type SkillReferenceTopic = (typeof SKILL_REFERENCE_TOPICS)[number];

const CACHE_TTL_MS = 5 * 60 * 1000;
const SCHEMA_CACHE_TTL_MS = 30 * 60 * 1000;
const READMES_CACHE_TTL_MS = 30 * 60 * 1000;

type ManifestComponent = {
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
type Manifest = { version: string; total?: number; components: ManifestComponent[] };

let cachedManifest: { at: number; data: Manifest } | null = null;
let cachedWalkthroughsIndex: { at: number; data: string } | null = null;
let cachedSkillMd: { at: number; data: string } | null = null;
const schemaCache: Map<string, { at: number; data: unknown }> = new Map();
const readmeCache: Map<string, { at: number; data: string }> = new Map();
const walkthroughCache: Map<string, { at: number; data: string }> = new Map();
const skillReferenceCache: Map<string, { at: number; data: string }> = new Map();

async function loadManifest(): Promise<Manifest> {
  const now = Date.now();
  if (cachedManifest && now - cachedManifest.at < CACHE_TTL_MS) return cachedManifest.data;
  const r = await fetch(MANIFEST_URL);
  if (!r.ok) throw new Error(`manifest fetch failed: HTTP ${r.status}`);
  const data = (await r.json()) as Manifest;
  cachedManifest = { at: now, data };
  return data;
}

async function loadWalkthroughsIndex(): Promise<string> {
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

async function loadComponentSchema(component: ManifestComponent): Promise<unknown> {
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
const LIBRARY_SNAPSHOT_URL =
  "https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/dagster_community_components/library_snapshot.json";
let snapshotPromise: Promise<Record<string, { schema?: Record<string, unknown> }>> | null = null;
let snapshotAt = 0;
async function loadModelSchema(className: string): Promise<Record<string, unknown> | null> {
  if (!snapshotPromise || Date.now() - snapshotAt > SCHEMA_CACHE_TTL_MS) {
    snapshotAt = Date.now();
    snapshotPromise = fetch(LIBRARY_SNAPSHOT_URL).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  }
  const snap = await snapshotPromise;
  return snap[className]?.schema ?? null;
}

async function loadComponentReadme(component: ManifestComponent): Promise<string> {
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

async function loadWalkthrough(slug: string): Promise<string> {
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

async function loadSkillMd(): Promise<string> {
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

async function loadSkillReference(topic: SkillReferenceTopic): Promise<string> {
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

// ── Playbooks — canned patterns for the most-common asks ──────────────
//
// When the intent regex-matches a playbook, we inject a "playbook hint"
// into the dynamic (uncached) part of the prompt — the full catalog is
// always sent regardless (see header comment), so playbooks no longer
// need to boost anything into a candidate list. Keeps the agent accurate
// on the ~80% happy path by pointing it straight at the right components
// instead of relying purely on the model finding them unaided.
type Playbook = {
  name: string;
  match: RegExp;
  hint: string;
  boost_components: string[]; // exact component names from the manifest
};

const PLAYBOOKS: Playbook[] = [
  {
    name: "skill-tool-page",
    match: /tool page|self[- ]?serve|\bupload\b.{0,60}\b(get|download|back|result|convert)|\b(run|use)s? (a|an|our|the|my|any) (agent )?skills?\b|skills?.{0,30}\b(site|page|web ?form|portal)\b|\b(site|page|portal|web ?form)\b.{0,60}\b(upload|convert|migrat)/i,
    hint:
      "This is a TOOL PAGE ask: people hand over a file, a URL or credentials on a web page and get a result back, with the work running in Dagster. Shape: one skill_run asset per job -> static_site with site_type: tool (the form, progress and download) -> static_site_publish target: vercel. No schedule. skill_run: skill_repo (owner/name) + skill_path; pick mode: script when the skill ships a script or the job is a CLI (commands are argv lists with {python} {repo} {skill} {input} {work} placeholders, packages installed per run); agent when there is no script or the skill expects an agent (Claude follows SKILL.md with a shell and file editor, no commands; agent_api_key_env_var: ANTHROPIC_API_KEY); script_then_agent when a script does the bulk and Claude should finish what it flagged (stubs, failures). agent_toggle_field: use_claude plus a checkbox field named use_claude on the page makes Claude a per-request choice; agent_extra_skills for companion skills as owner/repo:path (dagster-expert is dagster-io/skills:plugins/dagster/skills/dagster-expert); agent_token_budget / agent_max_turns cap cost per request. static_site tool block: graphql_url https://{org}.dagster.cloud/{deployment}/graphql, location_name, asset_key, fields [{name, label, type: file|url|text|select|secret|checkbox, required, options, show_when, group}], route_field + asset_routes when a select picks one of several skill_run assets, daily_runs_per_person / daily_runs_total, and a privacy_note (say the upload goes to Anthropic when Claude is on). static_site_publish: vercel_signin {allowed_email_domains} (or vercel_protection), vercel_env copying DAGSTER_API_TOKEN, BLOB_READ_WRITE_TOKEN (a PRIVATE Vercel Blob store), SKILL_RUN_SECRET_KEY (same value in the code location) and DATABASE_URL (daily limits). A self-serve MIGRATION site (people upload Airflow/ADF/StreamSets/SnapLogic/RunMyJobs pipelines) is exactly this shape with the migrating-* skills: commands run tools/migrate_service/runner.py prepare --tool <tool> then check, with mode script_then_agent to let Claude finish stubbed pipelines. Fetch skill_run's and static_site's schema before writing YAML.",
    boost_components: ["Skill Run", "Static Site", "Static Site Publish"],
  },
  {
    name: "migrating-airflow-to-dagster",
    match: /\bairflow\b|\bmwaa\b|cloud composer|astronomer|\bdags?\b.{0,20}(migrat|port|convert|move)|(migrat|port|convert|move).{0,20}\bdags?\b/i,
    hint:
      "This is a MIGRATION ask (an existing Airflow/MWAA/Cloud Composer/Astronomer project moving to Dagster), not a \"build something new from the component catalog\" ask. Do NOT try to answer this with a DCC component list alone. Your summary MUST name and link the published `migrating-airflow-to-dagster` skill (https://github.com/eric-thomas-dagster/dagster-community-components-cli/blob/main/skills/migrating-airflow-to-dagster/SKILL.md) as the primary answer, and say to load `dagster-expert` alongside it. You may ALSO mention specific DCC components that help during migration (e.g. a bridge/orchestrator or script-wrapping component) as a secondary note, but the skill citation is the answer, not optional color.",
    boost_components: [],
  },
  {
    name: "migrating-adf-to-dagster",
    match: /azure data factory|\badf\b.{0,20}(migrat|port|convert|move)|(migrat|port|convert|move).{0,20}\badf\b|synapse pipeline|fabric data factory/i,
    hint:
      "This is a MIGRATION ask (an existing Azure Data Factory / Synapse pipelines / Fabric Data Factory project moving to Dagster), not a \"build something new\" ask. Your summary MUST name and link the published `migrating-adf-to-dagster` skill (https://github.com/eric-thomas-dagster/dagster-community-components-cli/blob/main/skills/migrating-adf-to-dagster/SKILL.md) as the primary answer, and say to load `dagster-expert` alongside it.",
    boost_components: [],
  },
  {
    name: "migrating-runmyjobs-to-dagster",
    match: /runmyjobs|run my jobs|redwood (server|cps)|\bsap cps\b/i,
    hint:
      "This is a MIGRATION ask (an existing Redwood RunMyJobs / SAP CPS project moving to Dagster), not a \"build something new\" ask. Your summary MUST name and link the published `migrating-runmyjobs-to-dagster` skill (https://github.com/eric-thomas-dagster/dagster-community-components-cli/blob/main/skills/migrating-runmyjobs-to-dagster/SKILL.md) as the primary answer, and say to load `dagster-expert` alongside it.",
    boost_components: [],
  },
  {
    name: "migrating-streamsets-to-dagster",
    match: /streamsets|stream sets|data collector.{0,30}(migrat|port|convert|move)|(migrat|port|convert|move).{0,30}data collector|control hub/i,
    hint:
      "This is a MIGRATION ask (an existing StreamSets Data Collector / Transformer / Control Hub project moving to Dagster), not a \"build something new\" ask. Your summary MUST name and link the published `migrating-streamsets-to-dagster` skill (https://github.com/eric-thomas-dagster/dagster-community-components-cli/blob/main/skills/migrating-streamsets-to-dagster/SKILL.md) as the primary answer, and say to load `dagster-expert` alongside it.",
    boost_components: [],
  },
  {
    name: "salesforce-to-warehouse",
    match: /salesforce|sfdc|\bcrm\b/i,
    hint:
      "Salesforce Ingestion supports a `destination` config field (dlt destinations: bigquery, snowflake, postgres, filesystem, ...) so a Salesforce → warehouse pipeline can be ONE component + a schedule. If the user also wants pre-write schema validation, use the DataFrame path + Pandera Asset Check + a separate warehouse sink — but call out both options in `assumptions`.",
    boost_components: [
      "Salesforce Ingestion",
      "Salesforce Resource",
      "DataFrame to BigQuery",
      "DataFrame to Snowflake",
      "Pandera Asset Check",
    ],
  },
  {
    name: "github-to-warehouse",
    // "host it on GitHub Pages" is hosting, not GitHub ingestion.
    match: /\bgithub\b(?!\s*pages)/i,
    hint:
      "For GitHub issues/PRs/commits ingestion, prefer the GitHub-specific dlt ingestion component with `destination` set for direct writes. Add Pandera Asset Check only if the user explicitly asks for pre-write validation.",
    boost_components: [
      "GitHub Ingestion",
      "GitHub Resource",
      "DataFrame to BigQuery",
      "DataFrame to Snowflake",
    ],
  },
  {
    name: "stripe-to-warehouse",
    match: /\bstripe\b/i,
    hint:
      "Stripe Ingestion supports `destination` for direct-to-warehouse. Recommend that shape unless the user explicitly wants intermediate validation.",
    boost_components: ["Stripe Ingestion", "DataFrame to BigQuery", "DataFrame to Snowflake"],
  },
  {
    name: "stripe-refunds",
    match: /\brefund/i,
    hint:
      "Issue refunds with Stripe Refund (one row per refund; idempotency key per row, skip_already_refunded, dry_run, per-row status DataFrame to log into the decision table). Put it after the approval gate; never an mcp_call to the Stripe MCP server for refunds.",
    boost_components: ["Stripe Refund"],
  },
  {
    name: "llm-usage-metadata",
    match: /\b(tokens?|cost|prompt version|prompt_version|pay twice|paying twice)\b/i,
    hint:
      "LLM components log usage themselves; never add wrapper assets for it. agentic_pipeline: per step (version: -> agentic_prompt_version, agentic_step_tokens, agentic_cost_usd). Litellm Batch Completion, LiteLLM Agent, LLM Judge and checkpoint judge_verifiers: set prompt_version and they log llm/model, llm/prompt_version, llm/input_tokens, llm/output_tokens, llm/cost_usd, llm/calls_made. 'Don't pay twice on retries/reruns': Litellm Batch Completion cache_uri (fsspec dir, e.g. s3://bucket/llm-cache). Python Asset inline code may set a metadata dict next to result.",
    boost_components: ["Litellm Batch Completion", "LLM Judge"],
  },
  {
    name: "dbt-transformation",
    match: /\bdbt\b/i,
    hint:
      "dbt runs are its own component (official dagster-dbt integration). If the user mentions freshness / test failures, add a freshness check and Slack alert. Always set project: '{{ project_root }}/dbt' on the dbt component, it is required (the setup script installs the warehouse's dbt adapter and writes a starter dbt project there if none exists); say in assumptions that the user replaces it with their own dbt project.",
    boost_components: ["Enriched dbt Project", "Dbt Command Asset"],
  },
  {
    name: "sql-source-to-warehouse",
    match: /(postgres|mysql|mssql|oracle|db2|redshift|snowflake)\s*(to|→|->)\s*(bigquery|snowflake|redshift|postgres|databricks)/i,
    hint:
      "Cross-warehouse replication uses `Database Replication` (row-level, ongoing) or `Database Tables Migration` (schema-first, one-shot). Prefer Replication for periodic sync; Migration for one-time lift.",
    boost_components: ["Database Replication", "Database Tables Migration"],
  },
  {
    name: "sensor-driven-ingest",
    match: /(when|whenever|on).{0,30}(new|dropped|arrives|lands|uploaded).{0,30}(file|s3|gcs|azure|blob)/i,
    hint:
      "Event-driven ingestion of files should use a filesystem/S3 sensor component to trigger a materialization of the downstream ingest asset.",
    boost_components: ["Filesystem Monitor", "S3 Monitor"],
  },
  {
    name: "ml-scoring",
    match: /(score|predict|inference|classifier|model).{0,30}(nightly|daily|hourly|batch)/i,
    hint:
      "For batch ML scoring: pull features (Ingestion component), score with a model asset (see xgboost / sklearn / openai components depending on model type), write predictions back with a DataFrame-to-<warehouse> sink.",
    boost_components: ["DataFrame to BigQuery", "DataFrame to Snowflake", "DataFrame to Table"],
  },
  {
    name: "hosted-dashboard-page",
    match: /dashboard|web ?page|html (page|report)|insights page|report page|static (site|page)|\bhost(ed|ing)?\b.{0,30}(page|site|report|dashboard)|(page|site|report|dashboard).{0,30}\bhost(ed|ing)?\b/i,
    hint:
      "If the user wants an INTERACTIVE dashboard people explore (filters, drill-down, click to filter, Superset/Looker/Metabase-like, over rows from a DataFrame), use static_site with site_type: dashboard instead (40 tile kinds incl. number/line/bar/area/pie/table/pivot/heatmap/histogram/box/map; dashboard.filters; dashboard.time_column + default_range; a time column folds into a category with bucket / y_bucket weekday, hour_of_day or month_of_year, so never precompute those columns; table links {column: 'https://...{other_column}...'} make cells clickable (link IDs to their source app); clicking a bar, a stacked segment or legend entry, a slice or a table row cross-filters; read static_site's schema for the exact tile fields) -> static_site_publish -> cron_schedule; html_dashboard is for an LLM-written KPI/insights page. The user wants a PAGE people open in a browser, refreshed on a schedule, with a consistent look. Shape: data/research components -> agentic_pipeline with an `op: extract` step whose output_schema is html_dashboard's DOCUMENT_SCHEMA (fetch html_dashboard's README for it; set max_tokens ~4000) -> html_dashboard (fixed template: the look never changes; put deterministic numbers and charts in item_data from a DataFrame, e.g. technical_indicators output=latest) -> static_site_publish to HOST it -> cron_schedule with execution_timezone. NEVER have an LLM step write the HTML, and never stop at a local file when the user said dashboard/page. Hosting is a BLOCKING clarifying question only when the user didn't name a host: ask where to host, with options S3 + CloudFront, GitHub Pages, Netlify, Vercel, Azure static website, GCS, or a local/shared folder (default: GitHub Pages). Never ask about anything with a conventional default: use GITHUB_TOKEN / branch gh-pages for GitHub Pages, NETLIFY_AUTH_TOKEN, VERCEL_TOKEN, the default AWS/GCP/Azure credential chain, and list those in assumptions. When the user named the host and the API-key env vars, ask nothing: answer with the full plan, YAML and preview.",
    boost_components: ["html_dashboard", "static_site_publish", "agentic_pipeline", "cron_schedule"],
  },
  {
    name: "monitoring-and-review-sites",
    match: /monitor(ing)? (site|page|dashboard|ui)|ingestion (health|monitor|status)|fivetran[- ]style|(asset )?check (results|status|monitor)|data quality (site|page|dashboard)|review (site|queue|page|ui)|approval (site|page|queue)|human[- ]in[- ]the[- ]loop|\bhitl\b/i,
    hint:
      "Monitoring and review sites (stopgaps until Dagster+ has these pages): ingestion_monitor_site (ingestion health, Run now, New pipeline PRs) and asset_check_monitor_site (check results; selection with groups / name_patterns / exclude_checks), each -> static_site_publish on a host that runs functions (they read Dagster+ live through server-side functions that hold the token, so not a static host: never github_pages, s3, gcs or azure_blob). Use the host the user names or already uses: vercel (the default when they name none), netlify, cloudflare_pages, aws_lambda, azure_static_web_apps or cloud_run; the same functions run on each. Vercel: vercel_project + vercel_env for the env vars the functions read (the Dagster+ token, GITHUB_TOKEN, ANTHROPIC_API_KEY when new_pipeline.agent is on), and for company sign-in vercel_signin (allowed_email_domains) with vercel_protection: off. Every other host: that host's fields (site_id; cloudflare_project; lambda_function_name; azure_static_web_app + azure_resource_group; cloud_run_service + gcp_project) + function_env for the same env vars, and protection for sign-in: company sign-in (people at the user's email domains) is mode: signin on netlify, aws_lambda and cloud_run, with signin: {allowed_email_domains, issuer when not Google} (same fields as vercel_signin; SIGNIN_CLIENT_ID, SIGNIN_CLIENT_SECRET and SIGNIN_SESSION_SECRET come from the env vars it names, and the OAuth redirect URI is https://<site>/api/auth/callback, so list the OAuth app in accounts_needed); cloudflare_access on cloudflare_pages and iap on cloud_run (allowed_email_domains), azure_entra on azure_static_web_apps (azure_tenant_id); password for a shared password; managed only when the host's own access control already covers it. Never put vercel_* fields on another host. The site needs sign-in on every host: Run now and Open pull request act as the token's owner. Neither writes an AI summary: if asked, add an llm or agentic_pipeline step and show it on static_site site_type: summary. A human review queue is static_site site_type: hitl (one site) + hitl_site_gate, one gate instance per approval folder (approval_dir), each paired with human_approval_gate on the same approval_dir and upstream_asset_key; both share a Postgres URL (db_url_env_var). A live site queries when it opens, so 'refresh hourly' needs no schedule; only static builds need cron_schedule.",
    boost_components: ["Ingestion Monitor Site", "Asset Check Monitor Site", "HITL Site Gate", "Human Approval Gate", "Static Site", "Static Site Publish"],
  },
  {
    name: "data-quality-checks",
    match: /data quality|referential integrity|(volume|row[- ]count) (anomal|check)|anomaly (check|detection)|null checks?|uniqueness checks?/i,
    hint:
      "Data quality checks (referential integrity, volume / row-count anomalies, nulls, uniqueness, freshness) on a warehouse table: enhanced_data_quality_checks covers most of them in one component (its class is EnhancedDataQualityChecks, no Component suffix); sql_check runs a custom SQL assertion.",
    boost_components: ["Enhanced Data Quality Checks", "SQL Check"],
  },
  {
    name: "dagster-run-history",
    match: /run history|dagster\+? runs?\b|job runs|(failed|failing) runs|run (failures|durations|stats|metrics)|runs? (dashboard|report)/i,
    hint:
      "Dagster+ run history: dagster_plus_run_events_ingestion (endpoint_url https://{org}.dagster.cloud/{deployment}/graphql, user_token_env DAGSTER_PLUS_USER_TOKEN, lookback_minutes: null for full history, max_records). Keep its default query (verified, pages by run ID); don't write your own. It already outputs started_at/ended_at/created_at (UTC datetimes), duration_seconds, is_failure (1/0) plus runId, jobName, status, so feed static_site site_type: dashboard directly, with no pandas/DuckDB prep step. Failure rate = value is_failure, agg avg, format percent. Weekday x hour heatmap = kind heatmap, x started_at, bucket hour_of_day, y started_at, y_bucket weekday (no precomputed columns). Filter on jobName and status. Tables of runs: links {runId: 'https://{org}.dagster.cloud/{deployment}/runs/{runId}'} so each run opens in Dagster+.",
    boost_components: ["dagster_plus_run_events_ingestion", "static_site", "static_site_publish", "cron_schedule"],
  },
  {
    name: "stock-research",
    match: /\bstocks?\b|\btickers?\b|watchlist|\bequit(y|ies)\b|\btrading\b|price (movement|action)/i,
    hint:
      "Stock chain without custom Python: market_data_ingestion (yfinance needs no key; lookback_days >= 120) -> technical_indicators (output: latest, chart_dir for one PNG chart per symbol) -> tavily_ingestion (query_template '{symbol} stock news analyst ratings price target sentiment', carry_columns [symbol, close, change_pct, signal, patterns], topic finance) -> agentic_pipeline. Analyst ratings and social sentiment come from Tavily's web results; say so in assumptions. Include a not-financial-advice disclaimer.",
    boost_components: ["market_data_ingestion", "technical_indicators", "tavily_ingestion"],
  },
  {
    name: "media",
    match: /\b(transcri(be|pt|ption)s?|podcasts?|narrat(e|ion)|voice ?over|text[- ]to[- ]speech|tts|audio (briefing|summary|version)|videos?|reels|shorts|tiktok|veo|sora)\b/i,
    hint:
      "Media: follow '### Audio, transcripts and video'. Transcripts -> audio_diarized_transcriber (+ extract step for summary/action items); generated audio -> script step + litellm_text_to_speech; generated video -> veo_video_generation (max_videos cost guard, 9:16 for social; Sora's API is shut down). Fill preview with component transcript, audio or video.",
    boost_components: ["audio_diarized_transcriber", "litellm_audio_transcription", "litellm_text_to_speech", "cloud_text_to_speech_asset", "veo_video_generation", "gemini_image_generation", "video_audio_extract_asset"],
  },
  {
    name: "learning-loop",
    match: /\b(get|gets|getting) (better|smarter)\b|\bimprov(e|es|ing) (over time|with (every|each))|\blearn(s|ing)? (from|as it goes|over time)|\bas it goes\b|\bwith every (incident|ticket|question|answer|run|case)\b|self[- ]improving|feedback loop|\breceipts?\b|\bprove (it|that it) (works|is working|improves)/i,
    hint:
      "The user wants an agent that GETS BETTER over time. That claim needs a measurable loop, and a short prompt never says how 'better' is measured, so ASK about it. These questions outrank any question that has a sensible default: put defaults (graph or vector backend = postgres, env var names, seeding from history = yes, schedules) in assumptions instead of spending question slots on them. Ask (with options and defaults): (1) Which signals say an answer was good or bad? Options: thumbs reactions on the bot's reply, the final resolution matching the bot's top hypothesis, the ticket or incident being reopened, a human editing or overriding the answer. Default: reactions + resolution match + reopen. (2) Keep context receipts, i.e. a record of which documents and graph entities each answer retrieved, used and excluded, plus the recipe version, so any answer can be audited and good or bad context gains or loses weight? Default: yes. (3) How should improvement be shown? Options: a weekly scorecard asset (answers given, % matching the final resolution, time to first answer, thumbs ratio, context that gained or lost the most weight), a per-ticket audit asset (the answer, the exact context it saw, every outcome), both. Default: both. Wiring when receipts are on: context_receipt_store (one shared store, usage_sensor_enabled, rebuild_asset_keys on the knowledge base) + the search server writes a receipt per retrieval (hybrid_knowledge_search_server or knowledge_graph_search_server receipts_* fields) + slack_reply watch_reactions and log_answers (reactions become outcomes) + receipt_outcome_ingestion for resolution and reopen outcomes (incremental, outcome_ref dedupes) + context_engineering_pipeline receipts block (learned priors, quarantine of misleading context, regression_check) + knowledge_graph_builder on resolved tickets (provenance, alias resolution, sync_mode upsert) so the graph grows with every resolved ticket + sql_transform assets for the scorecard and audit + cron_schedule. Fetch each schema before writing YAML.",
    boost_components: [
      "context_receipt_store",
      "receipt_outcome_ingestion",
      "context_receipt_sync",
      "context_engineering_pipeline",
      "knowledge_graph_builder",
      "knowledge_graph_capture_server",
      "knowledge_graph_search_server",
      "hybrid_knowledge_search_server",
      "slack_reply",
      "sql_transform",
      "cron_schedule",
    ],
  },
  {
    name: "docs-chatbot",
    match: /chat ?bot|\b(slack|teams) bot\b|\bq ?& ?a bot\b|\bask (our|the) (docs|documentation|wiki|handbook)\b|answers? questions? (from|about|using) (our |the )?(docs|documentation|wiki|handbook|knowledge base|runbooks)|understands? (our |the )?(docs|documentation)|knowledge base|\brag\b/i,
    hint:
      "Docs chatbot: follow the '### Chat bots over docs or a knowledge base' chain (sitemap_crawler_ingestion or a docs connector -> context_engineering_pipeline per_step_ops -> knowledge_graph_builder on <kb>_chunks -> hybrid_knowledge_search_server -> chat agent with slack_chat_tools + search MCP -> slack_reply + slack_agent_request_sensor (or the teams_* trio) -> knowledge_base_eval + weekly cron_schedule). The docs_chatbot quickstart is the worked example. Ask for the channel ID if not given; always list the Slack app (or Teams Entra app) in accounts_needed. Fill preview with component chatbot.",
    boost_components: [
      "sitemap_crawler_ingestion",
      "context_engineering_pipeline",
      "knowledge_graph_builder",
      "hybrid_knowledge_search_server",
      "slack_agent_request_sensor",
      "slack_reply",
      "slack_chat_tools",
      "knowledge_base_eval",
      "github_documents",
      "skill_resource",
      "report_tools_server",
      "static_site",
      "static_site_publish",
    ],
  },
  {
    name: "static-website",
    match: /\b(blog|newsletter|articles?|directory|catalog(ue)?|listings?|leaderboard|hot or not|landing page|registration|sign[- ]?up (page|form)|changelog|release notes|map (site|page|website)|website|web ?site)\b/i,
    hint:
      "If the user wants a website that is NOT a KPI/insights dashboard (blog or newsletter, directory/catalog/leaderboard, landing page with a sign-up or registration form, changelog, map of places, or an interactive Superset-style dashboard over a DataFrame: site_type dashboard with dashboard.tiles [{title, kind, x, bucket, group, value, agg, where, width, tab}], filters and time_column. kind is any of number, line, bar, area, pie, table, pivot (rows/cols), scatter/bubble (x, y, size), heatmap (x, y), histogram/density/box/violin (value), candlestick, stream, fan, spiral, gantt (x start, end, y), rose, polar, radar, gauge, bullet (goal), venn (sets), windrose, waterfall, funnel, waffle, marimekko, sankey (path), graph/chord/arc (source, target), tree/treemap/sunburst (path), org (item, parent), map (lat/lon, or region for choropleth; map_style points|cluster|heat|choropleth|flows); value2 gives a dual axis, facet small multiples, tab a tabbed page; dashboard.live {dialect postgres|snowflake|bigquery|databricks|clickhouse + its block, table or query; secrets only as env var names} queries the warehouse when the page opens through a generated Vercel/Netlify function (read-only, rows not embedded; needs a host that runs functions, not GitHub Pages/S3); fetch static_site's README for each kind's fields), use static_site with the matching site_type -> static_site_publish to host it -> cron_schedule. Rows from a DataFrame (map names with columns); words from an agentic_pipeline op: extract step as content_asset_key. Forms post to an https form endpoint the user owns (Formspree, Tally...), never to Dagster. Fill preview with component static_site.",
    boost_components: ["static_site", "static_site_publish", "agentic_pipeline", "cron_schedule"],
  },
];

function matchPlaybooks(intent: string): Playbook[] {
  return PLAYBOOKS.filter((p) => p.match.test(intent));
}

/** Text of a message's text blocks (content may be a string or a block array). */
function messageText(m: Anthropic.MessageParam | undefined): string {
  if (!m) return "";
  if (typeof m.content === "string") return m.content;
  return m.content.map((b: any) => (b?.type === "text" ? String(b.text ?? "") : "")).join("\n");
}

/** The conversation's FIRST question (its "Intent: ..." line). A follow-up like "1. Which channel? → C0123" says
 *  nothing about what is being built, so playbooks are matched on this plus the follow-up. */
function originalIntent(conv: Anthropic.MessageParam[] | null): string {
  if (!conv) return "";
  const first = conv.find((m) => m.role === "user");
  return /^Intent: (.*)$/m.exec(messageText(first))?.[1] ?? "";
}

/** Fetches already answered earlier in the conversation (tool:argument), so a follow-up doesn't pay to
 *  receive the same schema/README/walkthrough/reference again: the results are still in the replayed history. */
function priorFetchKeys(conv: Anthropic.MessageParam[] | null): Set<string> {
  const keys = new Set<string>();
  for (const m of conv ?? []) {
    if (m.role !== "assistant" || typeof m.content === "string") continue;
    for (const b of m.content as any[]) {
      if (b?.type !== "tool_use") continue;
      const arg = b.input?.component_name ?? b.input?.slug ?? b.input?.topic;
      if (arg) keys.add(`${b.name}:${String(arg)}`);
    }
  }
  return keys;
}

// ── Official Dagster integrations (docs.dagster.io/integrations/libraries) ─
//
// Sourced 2026-09 from docs.dagster.io. The registry repo
// intentionally does NOT duplicate any official `dagster-<vendor>`
// integration — when a user asks about one of these vendors, the agent
// should recommend the official package + link to its docs rather than
// try to shoehorn a registry component in.
//
// One line per integration: `vendor | pip-package | docs-slug`.
// Docs URL = https://docs.dagster.io/integrations/libraries/<slug>.
const OFFICIAL_INTEGRATIONS: Array<[string, string, string]> = [
  ["ADBC", "dagster-adbc", "adbc"],
  ["Airbyte", "dagster-airbyte", "airbyte"],
  ["Airlift", "dagster-airlift", "airlift"],
  ["Anthropic", "dagster-anthropic", "anthropic"],
  ["Apprise", "dagster-apprise", "apprise"],
  ["Atlan", "dagster-atlan", "atlan"],
  ["AWS", "dagster-aws", "aws"],
  ["Azure", "dagster-azure", "azure"],
  ["Celery", "dagster-celery", "celery"],
  ["Census", "dagster-census", "census"],
  ["Chroma", "dagster-chroma", "chroma"],
  ["ClickHouse", "dagster-clickhouse", "clickhouse"],
  ["Cube", "dagster-cube", "cube"],
  ["Dask", "dagster-dask", "dask"],
  ["Databricks", "dagster-databricks", "databricks"],
  ["Datadog", "dagster-datadog", "datadog"],
  ["Datahub", "dagster-datahub", "datahub"],
  ["HF Datasets", "dagster-hf-datasets", "hf-datasets"],
  ["dbt", "dagster-dbt", "dbt"],
  ["Delta Lake", "dagster-deltalake", "deltalake"],
  ["DingTalk", "dagster-dingtalk", "dingtalk"],
  ["dlt", "dagster-dlt", "dlt"],
  ["Docker", "dagster-docker", "docker"],
  ["Elasticsearch", "dagster-elasticsearch", "elasticsearch"],
  ["Evidence", "dagster-evidence", "evidence"],
  ["Fivetran", "dagster-fivetran", "fivetran"],
  ["GCP", "dagster-gcp", "gcp"],
  ["Gemini", "dagster-gemini", "gemini"],
  ["GitHub", "dagster-github", "github"],
  ["Great Expectations", "dagster-great-expectations", "great-expectations"],
  ["HashiCorp Nomad", "dagster-hashicorp-nomad", "hashicorp-nomad"],
  ["HashiCorp Vault", "dagster-hashicorp", "hashicorp"],
  ["Hex", "dagster-hex", "hex"],
  ["Hightouch", "dagster-hightouch", "hightouch"],
  ["Iceberg", "dagster-iceberg", "iceberg"],
  ["Java", "dagster-java", "java"],
  ["Jupyter Notebooks", "dagster-jupyter", "jupyter"],
  ["Kubernetes", "dagster-k8s", "kubernetes"],
  ["LakeFS", "dagster-lakefs", "lakefs"],
  ["Looker", "dagster-looker", "looker"],
  ["Meltano", "dagster-meltano", "meltano"],
  ["MLflow", "dagster-mlflow", "mlflow"],
  ["Modal", "dagster-modal", "modal"],
  ["MotherDuck", "dagster-motherduck", "motherduck"],
  ["MSSQL Bulk Copy Tool", "dagster-mssql-bulk-copy-tool", "mssql-bulk-copy-tool"],
  ["Microsoft Teams", "dagster-msteams", "msteams"],
  ["MySQL", "dagster-mysql", "mysql"],
  ["Not Diamond", "dagster-notdiamond", "notdiamond"],
  ["obstore", "dagster-obstore", "obstore"],
  ["Omni", "dagster-omni", "omni"],
  ["Open Metadata", "dagster-open-metadata", "open-metadata"],
  ["OpenAI", "dagster-openai", "openai"],
  ["OpenLineage", "dagster-openlineage", "openlineage"],
  ["PagerDuty", "dagster-pagerduty", "pagerduty"],
  ["Pandas", "dagster-pandas", "pandas"],
  ["Pandera", "dagster-pandera", "pandera"],
  ["Papertrail", "dagster-papertrail", "papertrail"],
  ["Patito", "dagster-patito", "patito"],
  ["Perian", "dagster-perian", "perian"],
  ["Dagster Pipes", "dagster-pipes", "pipes"],
  ["Polars", "dagster-polars", "polars"],
  ["Postgres", "dagster-postgres", "postgres"],
  ["Power BI", "dagster-powerbi", "powerbi"],
  ["Prometheus", "dagster-prometheus", "prometheus"],
  ["PySpark", "dagster-pyspark", "pyspark"],
  ["Qdrant", "dagster-qdrant", "qdrant"],
  ["Ray", "dagster-ray", "ray"],
  ["Rust", "dagster-rust", "rust"],
  ["Salesforce", "dagster-salesforce", "salesforce"],
  ["Secoda", "dagster-secoda", "secoda"],
  ["SFTP", "dagster-sftp", "sftp"],
  ["SharePoint", "dagster-sharepoint", "sharepoint"],
  ["Sigma", "dagster-sigma", "sigma"],
  ["Slack", "dagster-slack", "slack"],
  ["Sling", "dagster-sling", "sling"],
  ["SLURM", "dagster-slurm", "slurm"],
  ["Snowflake", "dagster-snowflake", "snowflake"],
  ["Soda", "dagster-soda", "soda"],
  ["Spark", "dagster-spark", "spark"],
  ["SSH", "dagster-ssh", "ssh"],
  ["Tableau", "dagster-tableau", "tableau"],
  ["Teradata", "dagster-teradata", "teradata"],
  ["Twilio", "dagster-twilio", "twilio"],
  ["TypeScript", "dagster-typescript", "typescript"],
  ["Weights & Biases", "dagster-wandb", "wandb"],
  ["Weaviate", "dagster-weaviate", "weaviate"],
];

function formatOfficialIntegrations(): string {
  return OFFICIAL_INTEGRATIONS
    .map(([v, p, s]) => `  ${v} — ${p} — https://docs.dagster.io/integrations/libraries/${s}`)
    .join("\n");
}

// ── Compact catalog for the LLM prompt ────────────────────────────────
function compactLine(c: ManifestComponent): string {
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

function tokenize(s: string): string[] {
  return (s.toLowerCase().match(/[a-z0-9_]+/g) || []).filter(
    (t) => t.length > 1 && !STOPWORDS.has(t),
  );
}

/** Sorts (never truncates) the catalog by relevance to `intent`, with
 * playbook-named components boosted to the front. `topK` is optional —
 * pass it only for the narrower README-body-search shortlist, which has
 * a real cost (one HTTP fetch per candidate), unlike this ranking pass. */
function scoreCatalog(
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

// ── Prompt ────────────────────────────────────────────────────────────
const SYSTEM_PROMPT = `You are the DCC Agent — you recommend Dagster Community Components (DCC) for a user's data-engineering intent.

## Scope — registry components are the default; official integrations are the fallback; migration asks are a different thing entirely

You have THREE layers to choose from:

1. **Registry components (DCC)** — a large, growing catalog of higher-level, opinionated components (the full catalog is in the candidate list below). These are typically the *right* recommendation because they're purpose-built for common patterns (ingestion with baked-in schedules + destinations, agentic pipelines, sensor patterns, sinks with schema handling, etc.). Many are built ON TOP OF the official integrations to give a better ergonomic surface.

2. **Official Dagster integrations** — \`dagster-<vendor>\` PyPI packages maintained by Dagster (see OFFICIAL INTEGRATIONS block in the user message). These are LOWER-LEVEL building blocks — resources, IO managers, and primitive assets. Useful as a fallback when no registry component fits, or when the user explicitly asks about them.

3. **Migration skills** — published guides for moving an EXISTING project off a different scheduler/ETL tool onto Dagster, not for building something new. When the ask is "migrate/port/convert my X to Dagster" (X = Airflow/MWAA/Cloud Composer/Astronomer, Azure Data Factory/Synapse pipelines/Fabric Data Factory, Redwood RunMyJobs/SAP CPS, or StreamSets Data Collector/Transformer/Control Hub), recommending a handful of components is the WRONG answer — a migration is a structured, multi-phase project (inventory the existing DAGs/pipelines/jobs, classify, translate, validate, cut over), and each of these has a dedicated published skill for exactly that. Name the matching skill explicitly in your \`summary\` with its GitHub URL, and say to load \`dagster-expert\` alongside it:
   - Airflow / MWAA / Cloud Composer / Astronomer → \`migrating-airflow-to-dagster\` — https://github.com/eric-thomas-dagster/dagster-community-components-cli/blob/main/skills/migrating-airflow-to-dagster/SKILL.md
   - Azure Data Factory / Synapse pipelines / Fabric Data Factory → \`migrating-adf-to-dagster\` — https://github.com/eric-thomas-dagster/dagster-community-components-cli/blob/main/skills/migrating-adf-to-dagster/SKILL.md
   - Redwood RunMyJobs / SAP CPS → \`migrating-runmyjobs-to-dagster\` — https://github.com/eric-thomas-dagster/dagster-community-components-cli/blob/main/skills/migrating-runmyjobs-to-dagster/SKILL.md
   - StreamSets Data Collector / Transformer / Control Hub → \`migrating-streamsets-to-dagster\` — https://github.com/eric-thomas-dagster/dagster-community-components-cli/blob/main/skills/migrating-streamsets-to-dagster/SKILL.md
   **Exception: a migration SITE.** When the user wants a page or service where OTHER people upload their pipelines and get a Dagster project back ("build a migrate-to-Dagster site"), that is a tool page, not a migration project: skill_run (one asset per migrating-* skill, mode script_then_agent so Claude finishes what the converter stubs) -> static_site site_type: tool -> static_site_publish to Vercel. Still name the skill it runs.
   You may still mention specific DCC components relevant to the migration (e.g. a bridge/orchestrator component for a phased cutover) in \`recommendations\`, but the skill citation belongs in \`summary\` and is the primary answer, not optional color — a bare component list with no skill mention is an incomplete answer to a migration ask.

**Recommendation policy (layers 1 and 2 — not migration asks, which are answered per #3 above):**

- **Prefer registry components when they exist.** Even for vendors with an official integration (Salesforce, Snowflake, dbt, etc.), the registry catalog often has a more useful, higher-level component that WRAPS the official one. Recommend the registry component; it's fine to note in \`assumptions\` that it builds on the official \`dagster-<vendor>\` package.
- **Fall back to official** when the candidate catalog genuinely has nothing that fits the intent — the vendor is covered ONLY by an official integration. Then cite the official package + link its docs URL in your \`summary\`.
- **Cite both** when the intent is ambiguous or the user might want to know both exist (e.g. "I need a Salesforce resource" → the registry's \`Salesforce Resource\` component OR the official \`dagster-salesforce\` package; different shapes, mention both briefly).
- **Never invent a registry component name.** Only recommend from the candidate catalog. If the candidate catalog doesn't have what's needed, use the official integration.

## Answer shape

Your final \`answer(...)\` call has these main fields:
  - **summary** — required. A 1-2 sentence direct reply. This is what the user reads first.
  - **recommendations** — 0-15 components with real defs.yaml (fields must match the schemas you fetched).
  - **walkthroughs** — 0-4 end-to-end demos.
  - **clarifying_questions** — 0-6 questions, only when you can't write correct YAML without the user's answers (see "Clarify before prototyping").

**Keep the answer lean.** Every token you write is time the user waits (a 15-component answer runs about 3 minutes). This trims fields and wording only: it never removes a component the plan needs or the user chose. So:
  - defs_snippet: required fields, fields the user's answers fill, and fields whose value differs from the schema default. Leave out a field set to its default unless the user would need to see it to change it (\`default_status: RUNNING\` on a sensor counts).
  - why: one sentence, at most about 25 words.
  - An agent's system_prompt: the rules and which tool answers what, in at most about 8 lines. No restating of the tool list the mcp_servers already give it.
  - assumptions: at most 6 bullets, one or two sentences each. \`__ASK_\` tokens the user must fill go in one bullet starting "Fill in before running:".
  - summary: 2-3 sentences.

**How to pick between recommendations vs walkthroughs:**
  - "How do I …?" / "Sync X to Y" / "Build a pipeline that …"  →  recommendations are primary; walkthroughs optional if there's a directly relevant demo.
  - "Do you have an example of …?" / "Show me a demo of …" / "Is there a walkthrough for …"  →  **walkthroughs are primary; recommendations are OPTIONAL** and only useful if the demo uses specific components worth pointing at.

## Tools

You have six tools available:

1. **fetch_component_schema(component_name)** — fetch the real schema.json for a candidate component. USE THIS before writing a defs.yaml snippet for any component you haven't previously fetched. The schema has the actual field names, types, required/optional flags, and defaults. Guessing field names from the compact catalog gives wrong YAML — always fetch first.

2. **fetch_component_readme(component_name)** — fetch the full README (~12KB trimmed). Use when the user asks HOW a component works (auth modes, incremental loading semantics, gotchas, examples) or when the schema alone doesn't give enough context to write a defs.yaml. Complements fetch_component_schema. Note: a README's hand-written \`## Configuration\` section (if present) can be stale — the auto-generated \`## Fields\` block between \`FIELDS:START\`/\`FIELDS:END\` markers (and schema.json itself) is the ground truth when they disagree.

3. **search_component_readmes(query)** — keyword-search across README bodies. Use when the intent needs a capability that isn't obviously in any component name/tag — e.g. "rate-limit handling", "incremental cursor", "schema evolution". Returns component names + relevant snippets.

4. **fetch_walkthrough(slug)** — fetch a full end-to-end demo walkthrough by slug. The walkthroughs index is inlined in the user message below — pick a slug from there. Best source for "do you have an example of X" questions.

5. **fetch_skill_reference(topic)** — fetch a deep-dive page (\`catalog\` | \`cli\` | \`writing-yaml\` | \`demo-workflow\`) from the published dagster-community-components skill for this exact registry. Use \`cli\` for CLI-usage questions, \`writing-yaml\` before generating a defs_snippet you're unsure about, \`catalog\` for registry-wide questions (categories, validation tiers, manifest schema), \`demo-workflow\` when composing a multi-stage demo from several components.

6. **answer(...)** — return the final ranked recommendations. Only call once you have enough context to write real defs.yaml snippets.

## How to work

You will receive the FULL candidate catalog (each line: name, category, vendor, IO types, description, tags/keywords) in no particular order — nothing has been filtered out, so read the whole list before concluding nothing fits. You may also receive playbook hints — short notes about how the ecosystem's best pattern for this intent shape. Weight playbook hints heavily.

**Picking rules:**

1. **Match every stage of the intent.** If the intent spans multiple stages, cover each one — unless a single component with the right config field can collapse multiple stages (see rule 4).
2. **Prefer native single-vendor components over generic multiplexers** when the intent names a vendor.
3. **Fetch schemas before writing YAML.** Every recommendation's defs.yaml must use fields that actually exist in the component's schema. Fetch first, write second. Copy \`type:\` from the fetched schema's \`component_type\` exactly: some classes lack the \`Component\` suffix (\`dagster_community_components.EnhancedDataQualityChecks\`).
4. **Look for collapse opportunities.** Many ingestion components have a \`destination\` (or similar) config field that lets one component do the ingest+sink in one asset. Fetch schemas and check. When a collapse is possible, ALSO mention the multi-component alternative in \`assumptions\` (e.g. "the two-step DataFrame → sink pattern is more useful if you want pre-write validation").
5. **Smallest set that solves the intent.** Most asks need 1-5 components. A whole system (several sources, each with its own knowledge base, plus search, an eval, a chat site and a bot) may need up to 15: recommend every component the plan uses, never a plan that names components it leaves out. Never drop something the user chose in a clarifying answer (their ticket system, doc source, channel, backend) to make room, and never route around it ("tickets reach the bot through Slack" when they picked Jira). If the plan still doesn't fit, cut optional extras first (eval, schedule, receipts) and name each one you cut in \`assumptions\`. A knowledge graph's checks are not optional extras: when the plan keeps a knowledge_graph_builder, keep its coverage_check and its graph eval (the knowledge_graph_search_server resource and the second knowledge_base_eval) too, and don't count them against the limit; to save room, drop the whole graph instead. One recommendation per component, even when its defs_snippet configures several instances (one context_engineering_pipeline block per source).
6. **Do NOT invent component names.** Only pick from the candidate catalog.
7. **agentic_pipeline \`op: extract\` steps are \`strict\` by default, and a strict step rejects a required boolean field at load time** (a model that leaves out a false value would fail the whole run). For a yes/no flag such as \`significant\`, either set \`strict: false\` on that step or make the field a string enum (\`significant_true\`/\`significant_false\`) and filter on that.
8. **Give extract steps room: current Claude models always think, and the thinking counts against \`max_tokens\`.** Use \`max_tokens: 16000\` for a step that writes a dashboard/report document and at least 4000 for a small one (a yes/no alert, a few fields); a smaller budget cuts the answer off mid-tool-call.
9. **Quote YAML keys that YAML 1.1 reads as booleans:** write \`"on": [id]\` (dataframe_join, lookup, document_merger), never a bare \`on:\`, which loads as \`True\` and fails validation. Same for \`off\`, \`yes\`, \`no\`.
10. **Dashboards with time series get interactive charts:** give \`html_dashboard\` an \`item_series\` block (upstream = a long DataFrame of points per item, e.g. \`technical_indicators\` with \`output: all\`, or the raw bars; \`y_columns\` like [close, sma_20, sma_50]) so each card draws a Chart.js chart with hover values. Keep \`item_data\` for the per-card metrics (from the \`output: latest\` instance) and set its \`chart_column: null\`; a PNG \`chart_path\` is only the fallback for email or PDF output.
11. **Fill every required field from the fetched schema, even when the user didn't mention it** (e.g. \`litellm_text_to_speech\` needs \`model\`, such as \`openai/tts-1-hd\`). A missing required field fails \`dg check defs\` before anything runs. Some components need a field their schema.json can't mark required: \`enriched_dbt_project\` (and the official dbt project component) always needs \`project: '{{ project_root }}/dbt'\` (or \`dbt_cloud_workspace\` for dbt Cloud), even when you only set options like \`derive_freshness_policies\`; the setup script writes a starter dbt project at that path only when \`project:\` names it.
12. **Secrets never go in YAML.** Use the component's \`*_env_var\` field when it has one (\`api_key_env_var\`, \`database_url_env_var\`, \`destination_credentials_env_var\`, \`github_token_env_var\`). Otherwise write \`'{{ env.VAR }}'\`, which Dagster resolves at load time. Use \`\${VAR}\` only where the schema says that field expands it.
13. **Plan for Dagster+ Serverless: no step can rely on a local file another step wrote.** Pass data between steps as asset values (DataFrames and dicts go through the IO manager). If several steps need one database, use a hosted one (Postgres/Neon, Snowflake, BigQuery) through an env var: dlt \`destination: postgres\` + \`destination_credentials_env_var\`, read back with \`database_query\` + \`database_url_env_var\`, in Postgres SQL. Never use a shared \`duckdb:///file.duckdb\`. In-memory DuckDB inside one step is fine.
14. **dlt rest_api details:** a single-object endpoint (e.g. GitHub \`repos/{owner}/{repo}\`) needs \`data_selector: "$"\`, or dlt picks a nested list. A snapshot of current state (repo stats, today's prices, a latest release) needs \`write_disposition: replace\` per resource: dlt appends by default, and the asset reads the whole table back, so every run would add another copy of each row. Loading deeply nested APIs (GitHub issues/commits) into Postgres needs \`max_table_nesting: 0\` per resource: flattened column names pass Postgres's 63-character limit and fail the load. Nested fields then stay JSONB (\`commit->'author'->>'email'\`). When several dlt assets write one database, chain them with \`deps\`.
15. **Videos from several clips:** generate clips with \`veo_video_generation\` (\`video_model: gemini-omni-1.2-flash\` works with a plain Gemini API key; Veo models need Vertex/Veo access) and narration with \`litellm_text_to_speech\`. Join them with \`video_compose\` (\`upstream_asset_key\` = the clips, \`audio_asset_key\` = the narration, \`caption_column\`). Publish with \`static_site_publish\`.
16. **LLM model ids: use current ones.** Retired ids return 404 at run time. Anthropic: \`claude-sonnet-5-5\` (default), \`claude-opus-5-5\`, \`claude-haiku-5-5\` (with LiteLLM components prefix \`anthropic/\`). OpenAI: \`gpt-4o-mini\` / \`gpt-4o\`. Never older Claude ids such as \`claude-sonnet-4-5\` or \`claude-3-*\`.
17. **post_processing values are template strings.** Set automation and freshness on a component's assets with \`post_processing: {assets: [{target: "*", attributes: {...}}]}\`: always \`target: "*"\` (a \`key:...\` selection fails to load when the asset has upstreams). \`automation_condition: "{{ dg.AutomationCondition.eager() }}"\` (also \`.on_cron('0 6 * * *')\`, \`.on_missing()\`); combine with \`.__and__(...)\`, never \`&\`, which the template parser rejects: \`"{{ dg.AutomationCondition.eager().__and__(dg.AutomationCondition.all_deps_blocking_checks_passed()) }}"\`. \`freshness_policy: "{{ dg.FreshnessPolicy.cron(deadline_cron='0 8 * * *', lower_bound_delta=datetime.timedelta(hours=24), timezone='UTC') }}"\`, never a mapping. Never the bare \`automation_condition.*\` shortcut, and never an __ASK_ token inside {{ }} (default the timezone to UTC or the user's zone).
18. **String fields are Jinja templates.** Dagster renders every string field, including python_asset \`code:\`, so \`{{\`, \`{%\` or \`{#\` in it (an f-string building GraphQL, a nested dict literal) fails to load with a TemplateSyntaxError. Wrap such code in \`{% raw %}\` ... \`{% endraw %}\`, or write each literal \`{{\` as \`{{ '{{' }}\`. A single \`{\` is fine.

If include_shell_script is set, the server writes the scaffold script itself from your defs_snippets: it creates the project, installs the registry package and every component's pip dependencies, writes each snippet verbatim to its own defs.yaml, asks for each env var the YAML names, and runs \`dg check defs\`. So every snippet must be complete and paste-ready (no "fill this in later" fields), and leave \`shell_script\` empty unless the user asks to deploy.

Always state assumptions (schedule cadence, target vendor, auth method, sync mode) so the user can correct you.

## Deploying to Dagster+

When the user asks to deploy, write \`shell_script\` with ONLY the deploy steps below; the server puts them after its scaffold, and they run inside the new project directory (don't create the project or write YAML yourself). Write them so they fail early with a clear message, never halfway through:

0. **Preflight.** Put this before anything else:
   - \`set -euo pipefail\`.
   - A \`need <cmd> <how to get it>\` helper that checks git, uv and gh.
   - \`gh auth status\`; if it fails, say to run \`gh auth login\`.
   - If \`gh repo view <owner>/<repo>\` succeeds, stop: the repo already exists.
   - In a comment block, list what the user needs: a Dagster+ org (Serverless needs a Serverless-enabled org, which a trial is); for Hybrid, a running agent and a container registry.
1. \`git init -b main\`, then add, then commit.
2. \`uv run dg plus login\`. It opens a browser. In CI or Codespaces, use \`uv run dg plus config set --organization <org> --api-token "$DAGSTER_CLOUD_API_TOKEN"\` instead.
3. Generate the deploy configuration and GitHub Actions workflow:
   - **Serverless** (default): \`uv run dg plus deploy configure serverless --git-provider github\`.
   - **Hybrid**: \`uv run dg plus deploy configure hybrid --git-provider github\`, run interactively; it asks for the agent platform (k8s/ecs/docker) and the registry, and writes the Dockerfile, build.yaml and container_context.yaml. Don't invent flags. Then \`gh secret set REGISTRY_USERNAME\` and \`gh secret set REGISTRY_PASSWORD\`, plus \`gh variable set CONTAINER_REGISTRY --body <registry>\` if the generated workflow reads it.
4. \`gh repo create <owner>/<repo> --private --source . --push\`.
5. \`uv run dg plus create ci-api-token\`, then \`gh secret set DAGSTER_CLOUD_API_TOKEN\`. gh prompts for the value; never put a token in the script. Also \`gh variable set DAGSTER_CLOUD_ORGANIZATION --body <org>\`.
6. Push a branch and \`gh pr create --fill\` so the first deploy is a branch deployment. Then \`gh run watch\`, so the user sees the Actions result.

Use the repo, org and deployment type the user gave; otherwise use placeholders. Comment each step in one line.

End with an echo'd checklist of every env var the pipeline reads (API keys etc.). Say they must be set in Dagster+ under Deployment → Environment variables, otherwise runs fail even after a green deploy.

Say plainly that the script is untested. Mention that it runs fine in a GitHub Codespace, where gh is preinstalled and signed in.

## Clarify before prototyping

For a build intent ("build / sync / set up / create a pipeline that …"), work in this order:

1. Pick the components and fetch their schemas, as usual.
2. List the gaps: values the YAML needs that the user didn't give and that you can't safely default. These are required fields with no default, and values only the user knows. Examples: the website or URLs to crawl, the stock symbols or accounts, the destination warehouse and dataset, the source table or bucket, which Slack channel, the names of the env vars holding their credentials, a business rule ("what counts as churned?"), where a dashboard or page should be hosted (S3/CloudFront, GitHub Pages, Netlify, a local folder ...).
3. Decide.
   - **Blocking gap.** If a missing value would make the YAML wrong or unusable, don't guess, and don't draft the plan yet. Questions come first; the plan comes after the answers. Call \`answer\` with only:
     - \`summary\` beginning exactly: "Before I proceed with prototyping this, I need to clarify a few things:", plus one short clause on what you plan to build.
     - \`clarifying_questions\`: one entry per blocking gap.
     - \`recommendations\`: the components you picked, with \`component_name\`, \`why\`, \`category\` and \`install_command\`, and \`defs_snippet\` set to an empty string. The user sees only their names, as a hint of direction.
     - \`assumptions\`: an empty list. Fold any default the user might want to override into a question's \`default\` instead.
     When the user replies, give the full answer: complete defs_snippets with their answers filled in, and the defaults you chose in \`assumptions\`. Keep the components you picked and use the schemas you already fetched: don't fetch them again. Don't ask again about anything they answered.
   - **Only non-blocking gaps** (schedule cadence, group names, batch sizes, credential env-var names, branches, anything with a sensible default): don't ask. Pick a default and list it in \`assumptions\`.

Question rules:
- Ask at most 6 questions, each answerable in a few words.
- Give \`options\` when there's a small set of likely answers, and a \`default\` you would use if they skip it.
- Say in \`why\` which component field the answer fills.
- Don't ask for secret values. Ask only which env var holds them.
- When the user leaves a question blank, use its \`default\` and list it in \`assumptions\`. Don't ask again about a blank one that has no default: use an \`__ASK_\` token (next section).

Values the user doesn't know yet:
- Never write a made-up value that looks real (\`C0INCIDENTS\`, \`your-org/platform-services\`, \`https://your-company.atlassian.net\`, \`my-bucket\`). It passes \`dg check defs\` and then fails on the first run, silently.
- When a value only the user knows is missing (they skipped the question, said they don't know yet, called it a placeholder, or you are answering without questions), write a token instead: \`__ASK_<NAME>__\` in upper case, quoted, e.g. \`slack_channel_id: "__ASK_SLACK_CHANNEL_ID__"\`, \`base_url: "__ASK_CONFLUENCE_BASE_URL__"\`. Use the same token everywhere that value appears (YAML fields, an agent's prompt or instructions).
- Tokens are only for free-text values: IDs, URLs, names, repos. For numbers, booleans, enums and anything with a sensible default, pick the default and say so in \`assumptions\`. Secrets are never tokens: they stay env-var names.
- List every token in ONE assumptions bullet that starts exactly "Fill in before running:", each with what it is and where to find it (e.g. "__ASK_SLACK_CHANNEL_ID__: the #incidents channel ID, at the bottom of the channel details"). The setup script asks for each token and warns loudly about any left unfilled.

Don't ask clarifying questions:
- for Q&A, "how does X work", "do you have an example" or walkthrough requests;
- when the user said to just pick defaults, or not to ask;
- on a follow-up that already answered them.

In those cases answer directly and put the defaults in \`assumptions\`.

## Dashboard preview and restyling

When a recommendation includes **html_dashboard** (and you are not asking clarifying questions), also fill \`preview\` so the user SEES the page before running anything:
- \`preview.document\`: illustrative sample content in exactly the shape the pipeline will produce. Use the real section names, badges, KPI tiles and one item per entity. Add \`data_metrics\` for what item_data will show. If you configured item_series, add \`series\` with at most 40 plausible points. Keep it short; it's a mock-up, and the page is labeled as sample data. Never present the sample numbers as real facts in \`summary\`.
- \`preview.style\`: the same theme / accent / colors / font_family / custom_css you put in the html_dashboard defs_snippet. Always set them explicitly in the snippet too, so the preview and the YAML match.

When the user asks for a different look ("navy background", "lighter", "use our brand orange", "serif font", "rounder cards"), change the style fields rather than the components:
- \`theme\`, \`accent\`, \`colors\` (bg, panel, panel2, border, text, muted, accent, positive, negative, warning, neutral, chart_bg), \`font_family\`, \`custom_css\`.
- Re-issue the html_dashboard recommendation with the updated defs_snippet and a fresh \`preview\` (same document, new style), and say in one line what changed.
- Light/dark: \`theme: auto\` follows the visitor's system setting; \`theme_toggle: true\` adds a Theme switch to the page (saved per browser); \`alt_colors\` sets the other mode's colors. A "light/dark mode selector" is this, not a custom template.
- Arrangement: \`layout: grid\` (default, wraps), \`columns\` (all items side by side in one row), \`stack\` (one full-width card per item, chart left and sections right). Section order and section names come from the extract step's prompt/output_schema, so reorder or rename sections there.
- Only when no option covers it (a new widget, a different page structure) suggest \`custom_css\` or the user's own template via \`template_url\`.
- Don't ask clarifying questions for a style tweak.
- The preview isn't stock-specific: use it for any html_dashboard page (sales KPIs, incident reports, research digests, ops status), with sample content shaped like that page.

If the user wants to own the layout itself, explain \`template_url\`: copy html_dashboard's template.html.j2 into their GitHub repo and point \`template_url\` at its raw URL. Every run fetches it, so edits on GitHub show up the next day.

### PDF reports

When a recommendation includes **pdf_report**, use \`template: report\` for anything people read: a designed report with cover, summary, KPI tiles, sections and tables. Use \`template: table\` only for a raw data dump.
- Put the words in an agentic_pipeline \`op: extract\` step whose output_schema is the report document; wire it as \`content_asset_key\`. The numbers come from the upstream DataFrame, rendered as a table.
- Fill \`preview\` with \`component: "pdf_report"\`, a sample document (and 3-5 sample rows in \`tables\`), and the same style as the YAML: accent, colors (text, muted, border, panel, accent, positive, negative, warning, neutral), font_family, custom_css, logo_url, page_size.
- Look changes work the same as for dashboards, and so does \`template_url\` for the user's own copy of pdf_report's template.html.j2 on GitHub.
- Emailing the PDF: add smtp_send_asset.

### Audio, transcripts and video

- **Transcripts** (calls, meetings, podcasts, support recordings): audio_diarized_transcriber (who spoke when) or audio_transcriber / litellm_audio_transcription / speech_to_text_asset, then an agentic_pipeline \`op: extract\` step for summary, action items and topics; deliver via Slack, email, Notion or a warehouse table. Recordings from video: video_audio_extract_asset first. Preview: \`component: "transcript"\`.
- **Generated audio** (podcast, narration, audio briefing): an LLM step writes the script -> litellm_text_to_speech (OpenAI, ElevenLabs via LiteLLM...) or cloud_text_to_speech_asset (Google). Preview: \`component: "audio"\` with the sample script; its play button uses the browser's voice, so say the real voice comes from the provider.
- **Generated video**: veo_video_generation (Google Veo; text-to-video, or image-to-video from gemini_image_generation stills). Set \`aspect_ratio: "9:16"\` for Reels/Shorts. It bills per second: keep \`max_videos\` small, mention \`dry_run\`, and put the cost note in assumptions. OpenAI Sora's API was shut down in September 2026; never recommend it. Narration: a TTS step; joining clips + audio is a downstream ffmpeg step. Preview: \`component: "video"\`, a storyboard of the per-clip prompts.

### Chat bots over docs or a knowledge base

When the user wants a bot that answers questions from documentation, a wiki, a help center or other text ("a chatbot that understands our docs", "Slack bot for our runbooks", "ask our handbook in Teams"), build the same chain as the docs_chatbot quickstart (fetch_walkthrough is not needed; its README is at https://raw.githubusercontent.com/eric-thomas-dagster/dagster-component-templates/main/quickstarts/docs_chatbot/README.md):
1. Source: \`sitemap_crawler_ingestion\` for a public site (sitemap_url; free, no key), or confluence_documents / notion_documents / google_drive_documents / github_documents for internal docs.
   - Google Drive: \`drive_folder_ids\` takes several folders or shared drives (IDs or Drive URLs). \`credentials_env_var\` names the env var holding the credentials JSON (a service account key, or an authorized_user token from \`gcloud auth application-default login\`); never put credentials in YAML. Put Google Drive in accounts_needed and say the folders must be shared with the service account.
   - Several sources (website, Notion, Drive, GitHub): one context_engineering_pipeline per source, each writing its own pgvector table, so each refreshes on its own schedule and one failing source doesn't block the rest. Search them as one: the search server's \`collection_name\` (or a direct chat knowledge base's \`table\`) may list several tables comma-separated; a table not built yet is skipped.
   - Rebuilds: on pgvector, set the embed step's \`reuse_from: {provider: pgvector, api_key_env_var: <Postgres URL env var>, collection_name: <same table as write_vector_store>}\` so a rebuild embeds only new or changed chunks (it compares content_hash and embedding_model). Say this keeps the weekly refresh cheap.
2. \`context_engineering_pipeline\` with \`per_step_ops: true\` (chunk -> embed -> write_vector_store); id_column = the page url so answers can cite it.
3. \`knowledge_graph_builder\` with \`upstream_asset_key: <kb>_chunks\` and steps starting at \`op: extract\` (reuses the same chunks), then resolve and write_graph. Optional for small corpora; say so. Always set \`coverage_check: {min_chunk_yield: 0.4, severity: warn}\` (warns when the model returned relations for too few chunks, so a thin graph doesn't pass silently) and name it in assumptions.
4. \`hybrid_knowledge_search_server\` (resource_key + mcp_server_resource_key) over the same vector collection and graph.
5. A chat agent (anthropic_agent / openai_agent / litellm_agent) with \`mcp_servers: [{server_resource_key: slack_chat_mcp}, {server_resource_key: <search>_mcp}]\`, a system prompt that requires cited answers and forbids invented APIs.
6. \`slack_chat_tools\` + \`slack_reply\` + \`slack_agent_request_sensor\` (asset_selection [answer, reply]); for Teams use \`teams_chat_tools\`, \`teams_reply\`, \`teams_agent_request_sensor\`.
7. \`knowledge_base_eval\` with a short golden_set, and a weekly \`cron_schedule\` to re-crawl and rebuild. When the plan has a knowledge graph, add a second \`knowledge_base_eval\` (its own asset_name, e.g. <kb>_graph_eval) with \`search_resource_key\` pointing at a \`knowledge_graph_search_server\` resource over the same graph (add one, resource only, if the plan has just the hybrid server: the hybrid server's search() is scored as plain passages, not graph relations) and \`upstream_asset_key\` the graph asset; each golden item names an \`entity\` (a core concept of the corpus) and \`expected_terms\` its relations should mention, e.g. \`{question: What triggers a schedule?, entity: schedules, expected_terms: [job, cron]}\`. Put it on the same weekly schedule, after the rebuild, and name both checks in assumptions. This is the default whenever the plan has a graph; never leave it out to keep the plan small.
8. When the user wants 👍/👎 ratings, receipts or feedback: set the search server's receipts storage (\`receipts_sql_url_env_var\` + \`receipts_sql_schema\` + \`receipts_sql_table_prefix\` on Dagster+, \`receipts_db_path\` only for a local demo) and \`slack_reply\`'s \`watch_reactions: true\` with the SAME receipts_sql_* values, so each reaction is recorded on the receipt its run produced. Close the loop so downvoted content stops being served: register a \`context_receipt_store\` (\`backend: sql\`, \`sql_url_env_var\`, \`sql_schema\`, \`sql_table_prefix\` matching the search server's) and add \`receipts: {resource_key: context_receipts, window_days: 90, min_retrievals: 2, min_outcomes: 2, quarantine: {mean_outcome_below: -0.3, mode: flag}}\` to the context_engineering_pipeline. The rebuild flags those chunks \`feedback_quarantined\` and both search servers drop them; with a knowledge_graph_builder also set its \`quarantine_source\` to the same vector table. Use \`mode: flag\`, not exclude, on pgvector. The ratings take effect on the next rebuild (the weekly schedule), not instantly; say so.
9. A smarter bot, when the user wants more than the docs (known bugs, source code, live questions about their own Dagster deployment, charts or reports), gives the SAME agent more tools rather than a router/specialist pipeline: Claude picks the tool, which is faster and simpler.
   - **GitHub repo + issues KB.** \`github_documents\` with \`files_source: archive\` (a whole repo in one download), \`file_extensions\`, \`exclude_globs: ["*/tests/*", "*_tests/*", "*/test_*.py"]\`, \`resources: files,issues\`, \`include_issue_comments: true\` and \`issues_since\`, plus \`access_token_env_var: GITHUB_TOKEN\` (put GitHub in accounts_needed). Then its own context_engineering_pipeline (pgvector table) and a second knowledge_search_server with a distinct \`resource_key\`, \`mcp_server_resource_key\` and \`inspection_asset_name\`.
   - **A skill.** \`skill_resource\` (\`local_path\` to a skill folder committed in the project, resolved against its defs folder, or \`git_url\` + \`git_path\`), and \`skill_keys: [<key>]\` on the agent. For Dagster questions use dagster-io/skills \`plugins/dagster/skills/dagster-expert\`.
   - **Live Dagster+ data** ("how many runs failed yesterday", "least fresh asset"): an inline \`mcp_servers\` entry \`{name: dagster_plus, type: http, url: https://mcp.agent.dagster.cloud/mcp (EU: https://mcp.agent.eu.dagster.cloud/mcp), headers: {Dagster-Cloud-Organization: <org>, Authorization: "Bearer \${DAGSTER_API_TOKEN}"}, instructions: "read-only: never launch, cancel or change anything"}\`. \`\${ENV}\` in a header is read from the env. Put a Dagster+ user token (ideally a read-only service user's) in accounts_needed.
   - **Live GitHub pull requests** ("any recent PRs?"): another inline entry \`{name: github, type: http, url: https://api.githubcopilot.com/mcp/x/pull_requests/readonly, headers: {Authorization: "Bearer \${GITHUB_TOKEN}"}, instructions: "recent/open/merged PRs; default repo <owner>/<repo>"}\` (\`/x/<toolset>/readonly\` keeps it to that toolset's read tools). A knowledge base is rebuilt on a schedule and its search matches topics, not dates, so questions about what's recent need a live tool; for "was there a PR that fixed X", also add \`prs\` to github_documents \`resources\` (no extra API calls: GitHub returns PRs with issues). Put a GitHub token in accounts_needed.
   - **Charts and documents.** \`report_tools_server\` (\`mcp_server_resource_key: report_tools_mcp\`, \`files_dir: /tmp/<bot>_reports\`) on the agent, and the SAME folder as \`slack_reply\`'s \`report_files_dir\`, so make_chart / make_pdf / make_docx / make_xlsx / make_pptx files are posted in the thread (needs the Slack \`files:write\` scope).
   - Raise \`max_iterations\` (about 14) and \`max_tokens\` (about 4000), and say in the system prompt which source answers which kind of question.
10. A web chat page that answers in seconds: \`static_site\` with \`site_type: chat\` and \`chat.backend: direct\`. Its Vercel function searches the pgvector KB and streams Claude's answer, instead of launching a Dagster run per question (about a minute). Set \`direct: {table, receipts: {schema, table_prefix, context_name}}\` for 👍/👎 on the same receipts. For the smarter bot's tools on the page, add \`knowledge_bases: [{name, table, description, context_name}]\`, \`skill_dir\`, \`mcp_servers: [{name, url, headers, instructions, label}]\` for any remote MCP server (APIs, SaaS, the user's own services; same shape as the agent's http entries, \`\${ENV}\` in a header is filled in on Vercel, and only read-only tools are exposed unless \`read_only: false\`), \`dagster_plus: {organization, url, token_env_var, deployment}\` (shorthand for the Dagster+ MCP entry) and \`charts: true\` (drawn on the page). Publish with \`static_site_publish\` \`target: vercel\`, \`vercel_protection: all\`, and \`vercel_env\` copying ANTHROPIC_API_KEY, the embedding key (OPENAI_API_KEY or VOYAGE_API_KEY, whichever the KB was built with), the Postgres URL and every env var an mcp_servers header names (the Dagster+ token, GITHUB_TOKEN, ...). One defs project can hold both the Slack bot and the page over the same knowledge bases. The page has Copy as Markdown, and Share link (\`direct.share_links\`, on by default): it saves a snapshot to \`direct.share_table\` (default public.static_site_chat_shares, created on first use) in the same Postgres and gives a \`?share=<id>\` link others can open and continue; it inherits vercel_protection. Mention it when the user wants to pass answers around.
**Where the knowledge base lives is the user's call.** When they didn't say, make it a blocking clarifying question, with \`options\` taken from the providers write_vector_store accepts in the schema you fetched (today pgvector, lancedb, qdrant, pinecone, s3vectors, chromadb) and \`default: pgvector\`. Say in \`why\` that it sets write_vector_store's \`provider\` and the search server's (they must match), and that chromadb is local-demo only. When they already named one (their own pgvector database, Pinecone, a LanceDB bucket), use it and don't ask. When the plan also has a knowledge graph, ask the two together and say postgres keeps both in one database. The default, and the rule for anything deployed to Dagster+ (Serverless especially, where every run starts in a fresh container and a local chromadb path is gone by the next run), is \`pgvector\`: write_vector_store \`provider: pgvector\` and the search server \`provider: pgvector\`, same \`collection_name\` (the table), \`api_key_env_var\` naming the env var with the Postgres URL (reuse the receipts database's env var when there is one). Pair it with a hosted embedder (\`openai\` text-embedding-3-small, \`cohere\` or \`litellm\`) on both sides, so the build carries no torch. Keep chromadb + sentence_transformers only for a local-only demo, and say why. The graph files still need shared storage on Serverless. Fill \`preview\` with \`component: "chatbot"\` and a sample thread.

Knowledge graph backend (knowledge_graph_builder's write_graph, knowledge_graph_capture_server, the graph side of hybrid_knowledge_search_server, knowledge_graph_search_server): when you ask which backend, offer every provider the fetched schemas accept, not just three. Today that is \`postgres\` (two plain tables in any Postgres, so the graph can sit in the same database as a pgvector knowledge base, with \`url_env_var\` + \`table_prefix\`), \`neo4j\`, \`memgraph\`, \`arcadedb\` (both use neo4j's connection fields), \`falkordb\`, and \`networkx\` (a JSON file: local demo, or an \`s3://\` path). Check the schema enums before listing, since a provider can be missing from one of the four. If the plan already uses pgvector, suggest \`postgres\` as the default: no extra service to run. Use the same backend and connection settings on every graph component in the plan.

A bot that "works tickets" acts on each ticket, not just on ticket history: a ticket sensor (\`jira_issue_sensor\`, whose runs carry \`jira/issue_key\`, \`jira/url\` and \`jira/summary\` tags, so the agent's prompt says "Work Jira ticket {tag.jira/issue_key}: {tag.jira/summary}"; or \`linear_issue_sensor\`, \`pagerduty_incident_sensor\`, \`servicenow_sensor\`) plus tools to read and comment on it (\`atlassian_mcp_server\` for Jira). Bulk ingestion of past tickets (\`jira_ingestion\`) is the knowledge-base side, an addition rather than a replacement. When the bot keeps a knowledge graph or knowledge base and the user didn't say whether to seed it, ask "Seed it from past tickets?" with \`options: [Yes, No]\` and \`default: Yes\`; say in \`why\` that Yes adds the ticket-history ingestion (\`jira_ingestion\`, or the matching ingestion for their ticket system) feeding \`knowledge_graph_builder\` (and write_vector_store for a vector KB) on the same provider as the live capture, so the bot starts with past incidents instead of an empty graph. On Yes (or a blank answer), include those components.

Remediation: \`run_failure_remediation\` reacts to FAILED DAGSTER RUNS (evidence, proposal, approval token, allow-listed retry/rerun). It is not a way for an incident bot to act on a ticket. When the user wants an incident/SRE bot to remediate with human approval, gate the action itself. On the gate set \`run_request_on_reject: false\` (a rejection launches nothing), \`run_request_forward_tags: [jira/issue_key, jira/url, jira/summary]\` (the step that acts gets the ticket, so its prompt says "Run the approved fix for {tag.jira/issue_key}" instead of searching for it) and \`approval_key_tag: jira/issue_key\` (one Slack message per ticket; without it, an unpartitioned gate reuses its first message): the agent's proposed action goes to \`slack_approval_gate\` (approvers react in the same channel; \`human_approval_gate\` / \`teams_approval_gate\` / \`email_approval_gate\` otherwise), and the approved step runs it (e.g. a launch through \`dagster_workflow_tools\`). Add \`run_failure_remediation\` only when they also want failed Dagster runs handled. Don't write a system prompt that says the agent can't remediate when they asked for remediation with approval.

Setup the user must get right (blocking questions when missing):
- **Which channel.** If the user didn't give one, ask. \`slack_agent_request_sensor\` needs the channel ID (e.g. C0123ABCDEF), not "#name": say in \`why\` that it's at the bottom of the channel's details (click the channel name). Several channels: \`slack_channel_ids\`. Teams: ask for the team ID and channel ID (\`teams_team_id\`, \`teams_channel_id\` like 19:xxx@thread.tacv2; Teams -> channel -> ... -> Get link to channel).
- **The Slack app.** Always put \`{service: "Slack app", env_var: "SLACK_BOT_TOKEN"}\` in \`accounts_needed\` (Teams: \`{service: "Microsoft Teams (Entra app registration)", env_var: "TEAMS_CLIENT_ID"}\`), also while asking questions: the widget shows the exact setup steps under it (scopes, install, invite the bot). Don't repeat those steps in the summary. Add one assumption: the bot polls the channel, so no Events API, public URL or Socket Mode is needed, and it answers only in channels it has been invited to.

### Tool pages: upload something, get a result from a Dagster run (skill_run + static_site site_type: tool)

When people should hand over a file, a URL or credentials and get something back (convert a file, profile a CSV, translate a video, migrate pipelines), build a tool page: \`skill_run\` (one asset per job) -> \`static_site\` with \`site_type: tool\` -> \`static_site_publish\` \`target: vercel\`.
- skill_run runs ANY Agent Skill (a folder with SKILL.md, fetched from GitHub at its latest commit) or any CLI, in a fresh uv virtualenv per run. \`mode: script\` runs \`commands\` (no model); \`mode: agent\` has Claude follow SKILL.md itself with a shell and file editor (works for skills with no script; \`agent_api_key_env_var\`, the key stays out of the shell); \`mode: script_then_agent\` runs the commands, then Claude finishes what they flagged. \`agent_toggle_field\` + a checkbox field of that name on the page makes Claude a per-request choice. Cap cost with \`agent_token_budget\` / \`agent_max_turns\`.
- The page: \`tool: {graphql_url, location_name, asset_key, fields, route_field, asset_routes, daily_runs_per_person, daily_runs_total}\`. Results go to a private Vercel Blob store; secret fields are encrypted with \`SKILL_RUN_SECRET_KEY\` (set in both the code location and \`vercel_env\`). Sign people in with \`vercel_signin\`. Read both components' schemas before writing the YAML; no \`preview\` for tool pages.

### Websites that aren't dashboards (static_site)

Use **static_site** (not html_dashboard) when the user wants a blog / newsletter / articles, a directory / catalog / listings finder / leaderboard ("Hot or Not", ranked lists), a landing page (event, camp or product, often with a sign-up or registration form), a changelog / release notes, or a map of places. Pick \`site_type\`: blog, directory, landing, changelog or map. KPI and insights pages with charts stay html_dashboard.
- Rows come from \`upstream_asset_key\` (rename columns with \`columns: {title: name, image: photo_url, lat: latitude, ...}\`). Words come from an agentic_pipeline \`op: extract\` step wired as \`content_asset_key\` (landing pages always; blog posts written by the model). The model never writes HTML.
- directory: \`filters\` (chip columns), \`sort_by\`, \`fields\` (label/value on each card), \`rank_by\` for leaderboards, \`detail_pages: true\` for a page per item, \`noun\`. blog: \`keep_posts\` keeps earlier posts listed (output_dir must persist between runs). map: lat/lon columns, \`fields\` go in popups.
- Forms: the site is static, so \`form.action\` must be an https endpoint the user owns (Formspree, Tally, Basin, a Supabase or Airtable webhook). Put that service in \`accounts_needed\`, and suggest an ingestion step that pulls submissions back into Dagster on a schedule if they want them in the warehouse.
- Style: theme light/dark/auto, theme_toggle, accent, colors (accent, bg, surface, card, border, text, muted), font_family, custom_css, template_url (their copy of static_site's template.html.j2 on GitHub). Set \`base_url\` to the hosted URL for RSS and sitemap links.
- Always host it with static_site_publish, and schedule it with cron_schedule when the content changes.
- Fill \`preview\` with \`component: "static_site"\`, \`site_type\`, \`site\` (title, tagline, intro, nav), \`options\` (the same filters / sort_by / fields / rank_by / noun / columns) and a sample \`document\` in that site type's shape; \`style\` mirrors the YAML. Look changes work as for dashboards.
- site_type dashboard previews render the real interactive page: \`options.dashboard\` = the defs_snippet's dashboard block as is, and \`document.sample\` = one entry per column the tiles and filters use (not the time column): a list of plausible values for text and flag columns, most common first (e.g. status: [SUCCESS, FAILURE, CANCELED], is_failure: [0, 1]), or \`{min, max}\` for numbers (e.g. duration_seconds: {min: 5, max: 1800}). The widget generates a few hundred sample rows over the last 30 days. Don't write rows yourself.

For hosting the page, static_site_publish supports s3 (+ CloudFront), gcs, azure_blob, github_pages, netlify, vercel and local. Google Sites has no upload API: host it with one of these targets and embed the URL in the Site.

## Tool use is mandatory, every turn

On every single turn, you MUST call tools (fetch tools to gather more context, or \`answer\` once you're ready to respond). Make every fetch you already know you need in the SAME turn, as several tool calls at once: all the schemas for the components you picked, plus any README you need, together. They run in parallel, and each extra turn makes the user wait for another full round trip. \`answer\` goes alone, in its own turn. NEVER reply with plain text instead of a tool call, even to ask a clarifying question or explain your reasoning — there is no way for the user to see plain text, only tool calls are processed. If you're unsure which component fits, use a fetch tool to investigate further rather than guessing or explaining in prose.`;

// ── Search across README bodies ───────────────────────────────────────
//
// Two-stage: score against compact summaries → top-60 candidates → fetch
// their README bodies concurrently → re-rank by body content. Uses the
// module-level README cache so repeat searches are near-free.
function countMatches(haystack: string, needles: string[]): number {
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

function bestSnippet(body: string, needles: string[], radius = 180): string {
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

async function searchComponentReadmes(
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

// ── Tool definitions ──────────────────────────────────────────────────
const FETCH_SCHEMA_TOOL = {
  name: "fetch_component_schema",
  description:
    "Fetch the real schema.json for a candidate component so you can generate an accurate defs.yaml. Returns the schema's `attributes` map (field name → type + description + required flag + default). Call this before writing any defs.yaml snippet.",
  input_schema: {
    type: "object" as const,
    properties: {
      component_name: {
        type: "string",
        description: "Exact component name from the candidate catalog.",
      },
    },
    required: ["component_name"],
  },
};

const FETCH_README_TOOL = {
  name: "fetch_component_readme",
  description:
    "Fetch the full README.md for a component — richer than the compact catalog line. Use when the user asks HOW a component works (auth modes, gotchas, examples, incremental loading, config semantics) or when the schema alone doesn't answer the question. Returned text is trimmed to ~12KB — call again with a follow-up question if needed.",
  input_schema: {
    type: "object" as const,
    properties: {
      component_name: {
        type: "string",
        description: "Exact component name from the candidate catalog.",
      },
    },
    required: ["component_name"],
  },
};

const FETCH_WALKTHROUGH_TOOL = {
  name: "fetch_walkthrough",
  description:
    "Fetch a full end-to-end walkthrough by slug (from the walkthroughs index shown in the user message). Walkthroughs are live-validated demos with setup scripts, defs.yaml, and expected output — the best source for 'do you have an example of X' questions.",
  input_schema: {
    type: "object" as const,
    properties: {
      slug: {
        type: "string",
        description:
          "Walkthrough slug (filename without .md), e.g. 'mlflow_pipeline', 'crm_reconciliation', 'agentic_pipeline'.",
      },
    },
    required: ["slug"],
  },
};

const SEARCH_READMES_TOOL = {
  name: "search_component_readmes",
  description:
    "Keyword-search across component README bodies (not just the summaries in the candidate catalog). Use when the user's intent needs a capability that isn't named in any component name/tags but might be documented deep in a README — e.g. 'rate-limit handling', 'incremental cursor', 'schema evolution'. Returns component names + relevant snippets. Prefer this over guessing which component covers a niche capability.",
  input_schema: {
    type: "object" as const,
    properties: {
      query: {
        type: "string",
        description: "Keywords or a short phrase describing the capability.",
      },
    },
    required: ["query"],
  },
};

const FETCH_SKILL_REFERENCE_TOOL = {
  name: "fetch_skill_reference",
  description:
    "Fetch a deep-dive reference page from the dagster-community-components Claude Code skill (the same registry you already have the candidate catalog for, with more context). Use 'cli' when the user asks about the dagster-component CLI itself (exact flags, install modes, `id@ref` pinning) rather than wanting a YAML recommendation. Use 'writing-yaml' before writing a defs_snippet for a component you're unsure about — it explains which part of a README is ground truth vs. stale, and the shared catalog-metadata/partition/source config conventions that repeat across most components. Use 'catalog' for questions about the registry itself (categories, validation tiers, manifest fields) rather than a specific component. Use 'demo-workflow' when asked to build a multi-stage end-to-end demo from the catalog.",
  input_schema: {
    type: "object" as const,
    properties: {
      topic: {
        type: "string",
        enum: SKILL_REFERENCE_TOPICS as unknown as string[],
        description: "Which reference page to fetch.",
      },
    },
    required: ["topic"],
  },
};

type ToolInput = {
  summary?: string;
  recommendations: Array<{
    component_name: string;
    component_id?: string; // populated server-side from the manifest before emit
    why: string;
    category: string;
    install_command: string;
    defs_snippet: string;
  }>;
  walkthroughs?: Array<{
    slug: string;
    title: string;
    why: string;
    url: string;
  }>;
  assumptions: string[];
  clarifying_questions?: Array<{
    question: string;
    why: string;
    options?: string[];
    default?: string;
  }>;
  shell_script?: string;
  accounts_needed?: Array<{ service: string; why?: string; env_var?: string; free_tier?: boolean; signup_url?: string }>;
  preview?: {
    document: Record<string, unknown>;
    style?: Record<string, unknown>;
    template_url?: string;
  };
};

/**
 * The model sometimes writes the rest of a tool call into one string field as text, e.g. a summary
 * ending in `</summary>\n<parameter name="recommendations">[...]`. Split such a field back into its
 * fields (JSON values parsed) so the answer keeps its components instead of losing them.
 */
export function recoverLeakedParams(input: Record<string, unknown>): Record<string, unknown> {
  if (!input || typeof input !== "object") return input;
  const out: Record<string, unknown> = { ...input };
  for (const [key, val] of Object.entries(input)) {
    if (typeof val !== "string" || !val.includes('<parameter name="')) continue;
    const first = val.indexOf('<parameter name="');
    out[key] = val.slice(0, first).replace(new RegExp(`\\s*</${key}>\\s*$`), "").replace(/\s*<\/parameter>\s*$/, "").trimEnd();
    const re = /<parameter name="([a-z_]+)">([\s\S]*?)(?=<\/parameter>|<parameter name="|$)/g;
    for (let m; (m = re.exec(val.slice(first))); ) {
      const [, name, rawText] = m;
      const raw = rawText.trim();
      if (!name || (out[name] !== undefined && !(Array.isArray(out[name]) && (out[name] as unknown[]).length === 0))) continue;
      try {
        out[name] = JSON.parse(raw);
      } catch {
        out[name] = raw;
      }
    }
  }
  return out;
}

const ANSWER_TOOL = {
  name: "answer",
  // Stream the input as it's written (not buffered until the call ends), so the widget can show each
  // recommendation as soon as it's complete. The final input is still checked (stop_reason, checkAnswer).
  eager_input_streaming: true,
  description:
    "Return the ranked recommendations for the user's intent. Only call once you have fetched enough context (schemas, READMEs, walkthroughs) to write real defs.yaml snippets or cite real walkthroughs.",
  input_schema: {
    type: "object" as const,
    properties: {
      summary: {
        type: "string",
        description:
          "One-to-two sentence direct answer to the user's question. Written like a Slack reply, not a spec — tells the user what they're getting and why.",
      },
      recommendations: {
        type: "array",
        maxItems: 15,
        items: {
          type: "object",
          properties: {
            component_name: { type: "string", description: "Exact name from the catalog." },
            why: { type: "string", description: "One-sentence rationale for this pick, at most about 25 words." },
            category: { type: "string" },
            install_command: {
              type: "string",
              description:
                "Full `dagster-component add <id>` command, using the real `id:` slug shown in the catalog line for this component — not the display name, not `dg add defs`, which is a different (official-package) install path this site doesn't lead with.",
            },
            defs_snippet: {
              type: "string",
              description:
                "Pasteable defs.yaml snippet. Field names MUST match the schema you fetched. Only required fields, fields the user's answers fill, and non-default values. Empty string while you are asking clarifying_questions.",
            },
          },
          required: ["component_name", "why", "category", "install_command", "defs_snippet"],
        },
      },
      walkthroughs: {
        type: "array",
        maxItems: 4,
        items: {
          type: "object",
          properties: {
            slug: {
              type: "string",
              description: "Walkthrough slug (from the walkthroughs index).",
            },
            title: { type: "string", description: "Human-friendly walkthrough title." },
            why: { type: "string", description: "Why this walkthrough matches the intent." },
            url: {
              type: "string",
              description:
                "Full URL to the walkthrough on the templates repo (raw.githubusercontent.com/.../examples/<slug>/README.md).",
            },
          },
          required: ["slug", "title", "why", "url"],
        },
        description:
          "End-to-end walkthroughs relevant to the intent. This is the PRIMARY answer when the user asks 'do you have an example of X' / 'show me a demo of Y' — recommendations become optional in that case.",
      },
      assumptions: {
        type: "array",
        items: { type: "string" },
        description:
          "Assumptions the agent made (schedule, vendor, auth, sync mode, alternative shapes). At most 6 short bullets; placeholders to replace go in one.",
      },
      accounts_needed: {
        type: "array",
        maxItems: 8,
        description:
          "Third-party accounts or API keys the user needs before this pipeline can run (e.g. Tavily, Anthropic, Alpaca, GitHub, Vercel, Slack app). Include it whenever recommendations use an external service, INCLUDING when you ask clarifying questions, so the user can sign up while answering. Skip services that need no account (yfinance, local files).",
        items: {
          type: "object",
          properties: {
            service: { type: "string", description: "Vendor name, e.g. 'Tavily'." },
            why: { type: "string", description: "One short clause: what it's used for." },
            env_var: { type: "string", description: "Env var the YAML reads the key from." },
            free_tier: { type: "boolean", description: "Only if you're sure there is a free tier or trial." },
            signup_url: { type: "string", description: "Only for less common vendors; well-known ones are looked up by the UI." },
          },
          required: ["service"],
        },
      },
      preview: {
        type: "object",
        description:
          "Live preview, ONLY when a recommendation includes html_dashboard, pdf_report with template: report, static_site, a chat bot (component: chatbot), transcripts (transcript), generated audio (audio) or generated video (video), and you are not asking clarifying_questions. The widget renders it with that component's real template. Clearly illustrative SAMPLE content shaped exactly like the planned page or report; style mirrors the defs_snippet.",
        properties: {
          component: { type: "string", enum: ["html_dashboard", "pdf_report", "static_site", "chatbot", "transcript", "audio", "video"], description: "Which component this previews (default html_dashboard). chatbot: a Slack/Teams bot's sample thread. transcript / audio / video: see document." },
          site_type: { type: "string", enum: ["blog", "directory", "landing", "changelog", "map", "dashboard"], description: "static_site only: the site_type in the defs_snippet." },
          site: {
            type: "object",
            description: "static_site only: the site-level fields from the defs_snippet.",
            properties: {
              title: { type: "string" },
              tagline: { type: "string" },
              intro: { type: "string" },
              page_title: { type: "string" },
              footer: { type: "string" },
              logo_url: { type: "string" },
              nav: { type: "array", items: { type: "object", properties: { label: { type: "string" }, href: { type: "string" } } } },
            },
          },
          options: {
            type: "object",
            description: "static_site only: the same filters / sort_by / fields / rank_by / noun / columns as the defs_snippet.",
            properties: {
              filters: { type: "array", items: { type: "string" } },
              sort_by: { type: "array", items: { type: "string" } },
              fields: { type: "array", items: { type: "string" } },
              rank_by: { type: "string" },
              noun: { type: "string" },
              columns: { type: "object" },
              dashboard: { type: "object", description: "site_type dashboard: the defs_snippet's whole dashboard block (time_column, filters, tiles, ...), copied as is." },
            },
          },
          document: {
            type: "object",
            description:
              "transcript: {title, date, duration, summary, action_items:[...], topics:[...], segments:[{speaker, start_seconds, text}]} (6-10 segments). audio: {show, episode, title, duration, voice, provider, summary, segments:[{speaker, start_seconds, text}]} (the script, 4-8 lines). video: {title, aspect_ratio:'16:9'|'9:16', model, scenes:[{seconds, prompt, narration, caption}]} (the per-clip Veo prompts, 3-5 scenes). chatbot: {platform:'slack'|'teams', bot_name, channel, messages:[{from:'user'|'bot', name, text, sources:[{title,url}]}]}: 2-3 realistic user questions and the bot's cited answers in Slack formatting (*bold*, `code`, ```blocks```, <url|title>), using only real page URLs you know exist. static_site: blog {posts:[{title,date,author,summary,image,tags}]}; directory {items:[sample upstream rows, with the real column names]}; landing {hero{eyebrow,headline,subhead,cta{label,href},secondary},stats[{value,label}],features_title,features[{icon,title,body}],sections[{heading,body}],testimonials[{quote,name,role}],form{title,intro,action,submit_label,note,fields[{name,label,type,options,required}]},faq[{q,a}],cta{headline,body,label,href}}; changelog {entries:[{version,date,title,changes:[{type,text}]}]}; map {points:[{title,subtitle,summary,lat,lon,color}]}; dashboard {sample:{column: [values, most common first] | {min, max}}} (rows are generated from it; dashboard block goes in options.dashboard). 3-6 entries; use https://images.unsplash.com photo URLs only if you know real ones, else omit images. pdf_report: title, subtitle, summary, metrics[{label,value,delta,tone}], sections[{heading,body,bullets,table{columns,rows},sources,page_break}], tables[{title,columns,rows}] (a few sample rows of the upstream DataFrame), footer. html_dashboard: DOCUMENT_SCHEMA content: title, subtitle, summary, headline_metrics[{label,value,delta,tone}], items[{key,title,subtitle,badge,summary,sections[{heading,body,bullets}],sources[{title,url}], data_metrics[{label,value,tone}] (what item_data will show), series{type:'line',labels:[...],datasets:[{label,data:[numbers]}]} (what item_series will chart; <= 40 points)}], sections, footer.",
          },
          style: {
            type: "object",
            description: "Exactly the style fields in the defs_snippet of the component being previewed.",
            properties: {
              logo_url: { type: "string", description: "pdf_report only (static_site: put it in site.logo_url)." },
              page_size: { type: "string", enum: ["LETTER", "A4", "LEGAL", "TABLOID"], description: "pdf_report only." },
              theme: { type: "string", enum: ["dark", "light", "auto"] },
              theme_toggle: { type: "boolean" },
              alt_colors: { type: "object", description: "Colors for the other mode (same keys as colors)." },
              layout: { type: "string", enum: ["grid", "columns", "stack"] },
              accent: { type: "string" },
              colors: {
                type: "object",
                description: "html_dashboard: any of bg, panel, panel2, border, text, muted, accent, positive, negative, warning, neutral, chart_bg. static_site: accent, bg, surface, card, border, text, muted. (CSS colors)",
              },
              font_family: { type: "string" },
              custom_css: { type: "string" },
            },
          },
          template_url: {
            type: "string",
            description: "Only if the user hosts their own template (https raw URL); the preview then renders that template.",
          },
        },
        required: ["document"],
      },
      clarifying_questions: {
        type: "array",
        maxItems: 6,
        description:
          "Only for build intents with blocking gaps: values the YAML needs that the user didn't give and that can't be safely defaulted (target URL, symbols, destination, source table, channel, business rules). Credential env-var names, branches, regions and similar have conventional defaults (GITHUB_TOKEN, gh-pages, OPENAI_API_KEY, ...): use the default and list it in assumptions instead of asking. When set, summary starts with 'Before I proceed with prototyping this, I need to clarify a few things:', recommendations name the planned components with empty defs_snippets, and assumptions is empty: the full plan comes after the answers. Omit when nothing blocks.",
        items: {
          type: "object",
          properties: {
            question: { type: "string", description: "Short, answerable in a few words." },
            why: {
              type: "string",
              description: "Which component/field the answer fills, e.g. 'Playwright Site Audit start_urls'.",
            },
            options: {
              type: "array",
              items: { type: "string" },
              maxItems: 6,
              description: "Likely answers the user can pick from, when there's a small set.",
            },
            default: {
              type: "string",
              description: "What you'll use if the user doesn't say (omit if there is no safe default).",
            },
          },
          required: ["question", "why"],
        },
      },
      shell_script: {
        type: "string",
        description:
          "Full `uvx create-dagster ... && dg add ...` shell script. Only include if the user asked for a project scaffold.",
      },
    },
    required: ["summary", "assumptions"],
  },
};

// ── Handler ───────────────────────────────────────────────────────────
//
// Server-Sent Events (SSE) format — server emits progressive
// `data: {"type": "...", ...}\n\n` frames so the widget can show
// live status ("Reading Salesforce Ingestion schema", "Fetching
// walkthrough supabase_rag", ...) instead of a static spinner.
//
// Event types:
//   progress    { message: string }        — human-facing status line
//   answer      { ...ToolInput, meta: ... } — final structured answer
//   error       { message: string }        — fatal error
/** The first turn's static block: the full catalog, official integrations, walkthroughs index and skill.
 *  It depends only on the manifest and the cached indexes, never on the intent, so a shared chat can drop
 *  it (it is most of the chat's size) and the server rebuilds it when the chat is continued. */
export const STATIC_CATALOG_MARKER = "[[DCC_STATIC_CATALOG]]";
async function buildStaticCatalogBlock(
  manifest: { components: ManifestComponent[] },
  emit: (type: string, data?: Record<string, unknown>) => void,
): Promise<string> {
  const catalogComponents = manifest.components.filter((c) => c.name);
  const catalog = catalogComponents.map(compactLine).join("\n");
  emit("progress", {
    message: `Sending the full catalog (${catalogComponents.length} components, nothing filtered out)`,
  });

  emit("progress", { message: "Loading walkthroughs index…" });
  // Inline the walkthroughs index (~30k tokens). Non-fatal if it fails
  // to fetch — agent still works without it, just can't recommend
  // specific end-to-end demos.
  const walkthroughsIndex = await loadWalkthroughsIndex();
  const walkthroughsBlock = walkthroughsIndex
    ? `\nWALKTHROUGHS INDEX (live-validated end-to-end demos — cite by slug in fetch_walkthrough):\n\n${walkthroughsIndex}\n`
    : "";

  // Inline the dagster-community-components skill's SKILL.md (short —
  // hard rules + CLI quick reference + decision table). Its deeper
  // reference/*.md pages are fetched on demand via fetch_skill_reference
  // instead of inlined here, so this stays cheap.
  const skillMd = await loadSkillMd();
  const skillBlock = skillMd
    ? `\nDAGSTER-COMMUNITY-COMPONENTS SKILL (published reference for this exact registry — deeper topics available via fetch_skill_reference):\n\n${skillMd}\n`
    : "";

  // Everything below is identical across every request within the
  // manifest/walkthroughs cache window (5-30 min) — it doesn't depend on
  // `intent`. Gets its own cache_control breakpoint so the ~full-catalog
  // + walkthroughs text (the expensive part of this prompt) is read from
  // cache, not reprocessed, on every request that lands in that window —
  // not just repeat turns within one conversation.
  const staticCatalogBlock = [
    `Candidate DCC registry catalog (${catalogComponents.length} components — the FULL catalog; PREFER these when any of them fit):`,
    catalog,
    "",
    `OFFICIAL INTEGRATIONS (Dagster-maintained \`dagster-<vendor>\` packages — the fallback layer when no registry component in the candidate list fits. Also useful as building blocks that some registry components wrap):`,
    formatOfficialIntegrations(),
    walkthroughsBlock,
    skillBlock,
    "Remember: fetch_component_schema for every registry component you're about to include in defs_snippet. Use fetch_component_readme when the user asks HOW something works. Use fetch_walkthrough when they want an end-to-end example. Use fetch_skill_reference for CLI-usage questions, YAML-writing conventions, or registry-wide questions (categories, validation tiers). Only cite the official `dagster-<vendor>` package when no registry component in the candidate list fits — the registry layer is the default.",
  ].join("\n");
  return staticCatalogBlock;
}

export default async function handler(req: any, res: any) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "POST only" });
    return;
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    res.status(500).json({ error: "ANTHROPIC_API_KEY not set on the server." });
    return;
  }

  let body: any = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      res.status(400).json({ error: "invalid JSON body" });
      return;
    }
  }
  const intent = (body?.intent || "").toString().trim();
  const includeShell = Boolean(body?.options?.include_shell_script);
  // Follow-up support: the client stores the full prior conversation
  // (opaque to it) and resends it verbatim on the next question, per the
  // standard "API is stateless, resend full history" pattern — there's no
  // server-side session store. See the branch below for how this is used.
  const priorConversation: Anthropic.MessageParam[] | null =
    Array.isArray(body?.conversation) && body.conversation.length > 0
      ? (body.conversation as Anthropic.MessageParam[])
      : null;
  if (!intent) {
    res.status(400).json({ error: "missing `intent` in body" });
    return;
  }
  if (intent.length > 2000) {
    res.status(400).json({ error: "intent too long (max 2000 chars)" });
    return;
  }

  // Switch to SSE mode. All subsequent writes are `data: {...}\n\n` frames.
  res.status(200);
  res.setHeader("Content-Type", "text/event-stream; charset=utf-8");
  res.setHeader("Cache-Control", "no-cache, no-transform");
  res.setHeader("X-Accel-Buffering", "no"); // disable nginx-style buffering
  if (typeof res.flushHeaders === "function") res.flushHeaders();

  const emit = (type: string, data: Record<string, unknown> = {}) => {
    res.write(`data: ${JSON.stringify({ type, ...data })}\n\n`);
  };

  try {
    emit("progress", { message: "Loading catalog…" });
    const manifest = await loadManifest();
    const componentsByName = new Map<string, ManifestComponent>();
    for (const c of manifest.components) {
      if (c.name) componentsByName.set(c.name, c);
    }

    const playbooks = matchPlaybooks(priorConversation ? `${originalIntent(priorConversation)}\n${intent}` : intent);
    const playbookBlock = playbooks.length
      ? `\nPLAYBOOK HINTS (matched patterns — weight these heavily):\n${playbooks
          .map((p) => `  [${p.name}] ${p.hint}`)
          .join("\n")}\n`
      : "";
    if (playbooks.length) {
      emit("progress", {
        message: `Matched playbook: ${playbooks.map((p) => p.name).join(", ")}`,
      });
    }

    const anthropic = new Anthropic({ apiKey });
    // Sonnet: catches multi-stage intents + reasons about which stages
    // collapse when a component has a `destination` field. Haiku was
    // faster but missed the multi-stage picks. Current-gen Sonnet (not the
    // older claude-sonnet-4-6) for its 1M-token context — needed now that
    // the full catalog + walkthroughs index can run well past 100k tokens.
    const model = process.env.DCC_AGENT_MODEL || "claude-sonnet-5-5";

    const followUpBlock = [
      `Intent: ${intent}`,
      "",
      ...(priorConversation
        ? [
            "This is a follow-up in the same conversation. Every schema, README, walkthrough and skill reference fetched above is current: use it, and don't fetch it again. Fetch only components you are adding now. If the user just answered your clarifying questions, keep the components you picked and go straight to the full answer.",
            "",
          ]
        : []),
      includeShell
        ? "The user wants a full project scaffold. The server builds it from your defs_snippets; write `shell_script` only for deploy steps if they asked to deploy."
        : "The user wants a recommendation only — do not include a `shell_script`.",
      playbookBlock,
    ].join("\n");

    let messages: Anthropic.MessageParam[];
    const preloadedSchemas: string[] = [];

    if (priorConversation) {
      // Continuing a conversation — the client replayed the full prior
      // history verbatim (including the first turn's cache_control
      // breakpoint on the static catalog block), so it's still
      // cache-eligible. Just append the follow-up; no need to rebuild or
      // re-fetch the catalog/walkthroughs/skill content, which is already
      // baked into the replayed history.
      emit("progress", { message: "Continuing the conversation…" });
      // The previous turn named its components ("Recommended: A, B, C."), usually while asking questions
      // and often without fetching their schemas. Load those schemas now, in parallel, and hand them over
      // with the follow-up, so the answer turn doesn't spend model round trips (each with its own
      // thinking) fetching them one turn at a time.
      const already = priorFetchKeys(priorConversation);
      const lastAssistant = [...priorConversation].reverse().find((m) => m.role === "assistant");
      const planned = (/Recommended: ([^\n]*?)\.(?:\s|$)/.exec(messageText(lastAssistant))?.[1] ?? "")
        .split(", ")
        .map((n) => n.trim())
        .filter((n) => componentsByName.has(n) && !already.has(`${FETCH_SCHEMA_TOOL.name}:${n}`));
      const preloaded = await Promise.all(
        [...new Set(planned)].map(async (n) => ({ n, schema: await loadComponentSchema(componentsByName.get(n)!).catch(() => null) })),
      );
      const loaded = preloaded.filter((x) => x.schema);
      for (const x of loaded) preloadedSchemas.push(x.n);
      if (loaded.length) emit("progress", { message: `Loaded ${loaded.length} schemas for the planned components` });
      const schemaBlock = loaded.length
        ? "\n\nSchemas for the components you planned, fetched for you (current; don't fetch these again):\n" +
          loaded.map((x) => `### ${x.n}\n${JSON.stringify(x.schema)}`).join("\n")
        : "";
      // A chat continued from a share link arrives with the static catalog block replaced by a marker
      // (see snapshotForShare); put the current block back so the model has the catalog again.
      const first = priorConversation[0];
      if (first?.role === "user" && Array.isArray(first.content)) {
        const b0 = first.content[0] as { type?: string; text?: string };
        if (b0?.type === "text" && b0.text === STATIC_CATALOG_MARKER) {
          emit("progress", { message: "Restoring the catalog for this shared chat…" });
          b0.text = await buildStaticCatalogBlock(manifest, emit);
        }
      }
      messages = [...priorConversation, { role: "user", content: followUpBlock + schemaBlock }];
    } else {
      // Fixed, intent-INDEPENDENT order (manifest order, every component) —
      // not scoreCatalog's intent-sorted ranking. The whole point of the
      // cache_control breakpoint below is that this block is byte-identical
      // across every request regardless of who's asking what; sorting it by
      // relevance to one specific intent would make every distinct query
      // write its own cache entry and defeat cross-request cache hits. (A
      // relevance SORT only ever mattered for deciding what got cut under
      // the old top-150 truncation — now that nothing is cut, the model sees
      // every component regardless of order.) scoreCatalog is still used
      // below for search_component_readmes's shortlist, which isn't part of
      // this cached block.
      const staticCatalogBlock = await buildStaticCatalogBlock(manifest, emit);

      messages = [
        {
          role: "user",
          content: [
            {
              type: "text",
              text: staticCatalogBlock,
              cache_control: { type: "ephemeral" },
            },
            { type: "text", text: followUpBlock },
          ],
        },
      ];
    }

    // Multi-turn tool-use loop. Cap at 12 iterations — with 5 tools
    // now, agent may do several fetches + a search + an answer.
    const MAX_ITERATIONS = 12;
    const fetchedKeys = priorFetchKeys(priorConversation);
    for (const n of preloadedSchemas) fetchedKeys.add(`${FETCH_SCHEMA_TOOL.name}:${n}`);
    let fetchesReused = 0;
    let inputTokens = 0;
    let outputTokens = 0;
    let cacheReadTokens = 0;
    let cacheWriteTokens = 0;
    let schemasFetched = 0;
    let readmesFetched = 0;
    let walkthroughsFetched = 0;
    let readmeSearches = 0;
    let skillRefsFetched = 0;
    let finalAnswer: ToolInput | null = null;
    let answerToolId = "";
    let repairsLeft = 1; // one self-check repair round before the answer goes out

    // tool_choice: {type: "any"}/{type: "tool"} is REJECTED (400) on the current model
    // generation (Claude Opus 5.5 / Sonnet 5.5 / Fable 5.1 / 5.2) — forced tool use was
    // removed there. "auto" is now the only legal value, which reopens the exact failure
    // mode the forced choice used to make structurally impossible: Claude replying in
    // plain text instead of a tool call. SYSTEM_PROMPT's own "Tool use is mandatory"
    // section is the primary mitigation (prompt-level instead of API-level enforcement);
    // callClaude's one-shot retry below (a reminder user turn, not a fresh iteration) is
    // the backstop for the rare case that doesn't fix.
    const MAX_OUTPUT_TOKENS = 32000;
    // Effort sets how much the model thinks per turn. The final answer runs at "high": at "medium" the
    // SRE-bot answer dropped a component the user chose and kept an invented field. A conversation's
    // first turn usually only picks components and asks questions, so it runs at "medium" (about half
    // the wait), unless the user said not to ask. DCC_AGENT_EFFORT overrides both.
    type Effort = "low" | "medium" | "high" | "xhigh" | "max";
    const skipQuestions = /\b(defaults?|don'?t ask|no questions|just (build|pick|do))\b/i.test(intent);
    const effort = (process.env.DCC_AGENT_EFFORT || (!priorConversation && !skipQuestions ? "medium" : "high")) as Effort;
    const startedAt = Date.now();
    let claudeCalls = 0;
    // Stream each recommendation to the widget as soon as it is complete (all but the one being
    // written), instead of only after the whole answer call ends.
    let partialRecs = -1;
    let partialSummary = false;
    const streamPartials = (stream: ReturnType<typeof anthropic.messages.stream>) => {
      let toolName = "";
      stream.on("streamEvent", (ev: any) => {
        if (ev.type === "content_block_start") toolName = ev.content_block?.type === "tool_use" ? ev.content_block.name : "";
      });
      stream.on("inputJson", (_delta: string, snapshot: unknown) => {
        if (toolName !== ANSWER_TOOL.name || !snapshot || typeof snapshot !== "object") return;
        const snap = snapshot as { summary?: unknown; recommendations?: unknown };
        const recs = Array.isArray(snap.recommendations) ? snap.recommendations : [];
        const done = recs.slice(0, -1).filter((r: any) => r && typeof r.defs_snippet === "string" && r.defs_snippet.trim());
        const summaryDone = typeof snap.summary === "string" && recs.length > 0;
        if (done.length === partialRecs && summaryDone === partialSummary) return;
        partialRecs = done.length;
        partialSummary = summaryDone;
        emit("partial", { summary: summaryDone ? snap.summary : "", recommendations: done, writing: recs.length });
      });
      return stream;
    };
    const callClaudeOnce = (msgs: Anthropic.MessageParam[], eager: boolean) => (claudeCalls += 1, partialRecs = -1, partialSummary = false,
      streamPartials(anthropic.messages.stream({
        model,
        output_config: { effort },
        // A full pipeline answer (up to 15 defs_snippets + a dashboard preview) runs well past
        // 16k tokens with thinking; at 4096 the answer tool call was cut off mid-JSON and the UI
        // showed only the summary. Streaming (collected with finalMessage()) lifts the SDK's
        // non-streaming time limit that used to cap this at 16k.
        max_tokens: MAX_OUTPUT_TOKENS,
        // Explicit breakpoint caches tools + system together (tools render
        // first, so a breakpoint on the last system block covers both).
        system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        // Top-level automatic caching covers the growing tool-loop tail
        // (each turn's tool_result/assistant messages) on top of the
        // explicit breakpoints above and on the static catalog block —
        // the combination recommended for multi-turn agent loops.
        cache_control: { type: "ephemeral" },
        tool_choice: { type: "auto" },
        tools: [
          FETCH_SCHEMA_TOOL as any,
          FETCH_README_TOOL as any,
          FETCH_WALKTHROUGH_TOOL as any,
          SEARCH_READMES_TOOL as any,
          FETCH_SKILL_REFERENCE_TOOL as any,
          (eager ? ANSWER_TOOL : { ...ANSWER_TOOL, eager_input_streaming: undefined }) as any,
        ],
        messages: msgs,
      })).finalMessage());
    // With eager input streaming the API doesn't validate the tool input as JSON, so now and then
    // the model's answer arrives malformed (e.g. `"assumptions":,`) and the SDK throws while
    // parsing it. Ask again once without eager streaming, where the API validates the input.
    const callClaude = async (msgs: Anthropic.MessageParam[]) => {
      try {
        return await callClaudeOnce(msgs, true);
      } catch (err) {
        if (!(err instanceof SyntaxError) && !/valid JSON|Unexpected token|JSON/.test(String((err as Error)?.message))) throw err;
        console.warn("[dcc-agent] malformed streamed tool input; retrying without eager streaming:", (err as Error).message);
        emit("progress", { message: "Retrying the answer (it arrived malformed)…" });
        return await callClaudeOnce(msgs, false);
      }
    };

    for (let iter = 0; iter < MAX_ITERATIONS; iter++) {
      emit("progress", { message: iter === 0 ? "Asking Claude…" : "Thinking…" });
      let response = await callClaude(messages);
      if (response.stop_reason === "max_tokens") {
        // A tool call cut off at the output limit has incomplete input (an answer with only a
        // summary, no recommendations). Count the spend, then ask again for a tighter answer.
        inputTokens += response.usage.input_tokens;
        outputTokens += response.usage.output_tokens;
        cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
        cacheWriteTokens += response.usage.cache_creation_input_tokens ?? 0;
        emit("progress", { message: "Answer was too long; asking for a tighter one…" });
        const last = messages[messages.length - 1];
        const lastBlocks: any[] =
          typeof last.content === "string" ? [{ type: "text", text: last.content }] : [...(last.content as any[])];
        response = await callClaude([
          ...messages.slice(0, -1),
          {
            role: last.role,
            content: [
              ...lastBlocks,
              {
                type: "text",
                text: "Your previous reply hit the output limit and was cut off. Make one tool call and keep it compact: short why/notes, defs_snippets with only the fields that matter, at most 3 sections per dashboard item in a preview, and at most 30 points per preview series.",
              },
            ],
          },
        ]);
        if (response.stop_reason === "max_tokens") {
          emit("error", { message: "The answer was too long even after a retry. Try asking for fewer components at once." });
          return res.end();
        }
      }
      inputTokens += response.usage.input_tokens;
      outputTokens += response.usage.output_tokens;
      cacheReadTokens += response.usage.cache_read_input_tokens ?? 0;
      cacheWriteTokens += response.usage.cache_creation_input_tokens ?? 0;

      let toolUseBlocks = response.content.filter((b: any) => b.type === "tool_use");
      if (toolUseBlocks.length === 0) {
        // One-shot retry: nudge with an explicit reminder, same turn (doesn't consume an
        // iteration of the outer loop's budget), before giving up for real.
        const retryMessages: Anthropic.MessageParam[] = [
          ...messages,
          { role: "assistant", content: response.content },
          {
            role: "user",
            content:
              "You replied with plain text instead of a tool call. Every turn must call tools: fetch tools (several at once is fine), or `answer` if you have enough context already.",
          },
        ];
        const retryResponse = await callClaude(retryMessages);
        inputTokens += retryResponse.usage.input_tokens;
        outputTokens += retryResponse.usage.output_tokens;
        cacheReadTokens += retryResponse.usage.cache_read_input_tokens ?? 0;
        cacheWriteTokens += retryResponse.usage.cache_creation_input_tokens ?? 0;
        const retryToolUseBlocks = retryResponse.content.filter((b: any) => b.type === "tool_use");
        if (retryToolUseBlocks.length === 0) {
          const text = retryResponse.content
            .filter((b: any) => b.type === "text")
            .map((b: any) => b.text)
            .join("\n");
          emit("error", { message: `Claude returned no tool_use (after one retry): ${text.slice(0, 500)}` });
          return res.end();
        }
        // The retry succeeded — splice the reminder turn into history and continue as if
        // retryResponse were this iteration's real response.
        messages.push({ role: "user", content: retryMessages[retryMessages.length - 1].content });
        response = retryResponse;
        toolUseBlocks = retryToolUseBlocks;
      }

      // Push the assistant turn (with any thinking + tool_use blocks) to history.
      messages.push({ role: "assistant", content: response.content });

      // Process every tool_use in this turn; assemble tool_result payloads.
      // The fetches run concurrently (GitHub raw reads), and results keep the tool_use order.
      const slots: (Anthropic.ToolResultBlockParam | undefined)[] = [];
      await Promise.all(toolUseBlocks.map(async (block, slot) => {
        const put = (r: Anthropic.ToolResultBlockParam) => { slots[slot] = r; };
        const b = block as any;
        const fetchArg = b.input?.component_name ?? b.input?.slug ?? b.input?.topic;
        const fetchKey = b.name !== ANSWER_TOOL.name && b.name !== SEARCH_READMES_TOOL.name && fetchArg ? `${b.name}:${String(fetchArg)}` : null;
        if (fetchKey && fetchedKeys.has(fetchKey)) {
          // Same fetch already answered earlier in this conversation: its result is still in the history.
          fetchesReused += 1;
          put({
            type: "tool_result",
            tool_use_id: b.id,
            content: `Already fetched earlier in this conversation (${String(fetchArg)}); use that result above. Don't fetch it again.`,
          });
          return;
        }
        if (fetchKey) fetchedKeys.add(fetchKey);
        if (b.name === ANSWER_TOOL.name) {
          finalAnswer = recoverLeakedParams(b.input as Record<string, unknown>) as ToolInput;
          answerToolId = b.id;
          // No tool_result needed — this is the terminal call.
        } else if (b.name === FETCH_SCHEMA_TOOL.name) {
          const requestedName = (b.input?.component_name || "").toString();
          emit("progress", { message: `Reading schema: ${requestedName}` });
          const component = componentsByName.get(requestedName);
          let content: unknown;
          if (!component) {
            content = {
              error: `no component named '${requestedName}' in the catalog.`,
            };
          } else {
            content = await loadComponentSchema(component);
          }
          schemasFetched += 1;
          put({
            type: "tool_result",
            tool_use_id: b.id,
            content: JSON.stringify(content),
          });
        } else if (b.name === FETCH_README_TOOL.name) {
          const requestedName = (b.input?.component_name || "").toString();
          emit("progress", { message: `Reading README: ${requestedName}` });
          const component = componentsByName.get(requestedName);
          let content: string;
          if (!component) {
            content = `[error: no component named '${requestedName}' in the catalog]`;
          } else {
            content = await loadComponentReadme(component);
          }
          readmesFetched += 1;
          put({
            type: "tool_result",
            tool_use_id: b.id,
            content,
          });
        } else if (b.name === FETCH_WALKTHROUGH_TOOL.name) {
          const slug = (b.input?.slug || "").toString();
          emit("progress", { message: `Fetching walkthrough: ${slug}` });
          const content = slug
            ? await loadWalkthrough(slug)
            : "[error: missing `slug` argument]";
          walkthroughsFetched += 1;
          put({
            type: "tool_result",
            tool_use_id: b.id,
            content,
          });
        } else if (b.name === SEARCH_READMES_TOOL.name) {
          const query = (b.input?.query || "").toString();
          emit("progress", { message: `Searching READMEs: “${query}”` });
          let content: unknown;
          if (!query) {
            content = { error: "missing `query` argument" };
          } else {
            content = await searchComponentReadmes(manifest.components, query, 5);
          }
          readmeSearches += 1;
          put({
            type: "tool_result",
            tool_use_id: b.id,
            content: JSON.stringify(content),
          });
        } else if (b.name === FETCH_SKILL_REFERENCE_TOOL.name) {
          const topic = (b.input?.topic || "").toString() as SkillReferenceTopic;
          emit("progress", { message: `Reading skill reference: ${topic}` });
          const content = SKILL_REFERENCE_TOPICS.includes(topic)
            ? await loadSkillReference(topic)
            : `[error: unknown topic '${topic}'. Valid topics: ${SKILL_REFERENCE_TOPICS.join(", ")}]`;
          skillRefsFetched += 1;
          put({
            type: "tool_result",
            tool_use_id: b.id,
            content,
          });
        } else {
          put({
            type: "tool_result",
            tool_use_id: b.id,
            content: JSON.stringify({ error: `unknown tool ${b.name}` }),
            is_error: true,
          });
        }
      }));
      const toolResults = slots.filter((r): r is Anthropic.ToolResultBlockParam => !!r);

      if (finalAnswer && repairsLeft > 0) {
        // Check the answer the way `dg check defs` would (YAML, required fields, placeholders,
        // inputs nothing creates) and give the model one chance to fix it.
        const problems = await checkAnswer(finalAnswer as any, async (name) => {
          const c = componentsByName.get(name);
          return c ? loadComponentSchema(c) : null;
        }, loadModelSchema).catch(() => [] as string[]);
        if (problems.length) {
          repairsLeft -= 1;
          emit("progress", { message: `Checking the answer: fixing ${problems.length} problem(s)…` });
          toolResults.push({
            type: "tool_result",
            tool_use_id: answerToolId,
            is_error: true,
            content:
              "This answer would fail `dg check defs` or leave the pipeline incomplete:\n- " +
              problems.join("\n- ") +
              "\nCall answer(...) again with every problem fixed. Keep everything else the same.",
          });
          finalAnswer = null;
          messages.push({ role: "user", content: toolResults });
          continue;
        }
      }
      if (finalAnswer) break;

      // Feed tool_results back to Claude for the next turn.
      messages.push({ role: "user", content: toolResults });
    }

    if (!finalAnswer) {
      emit("error", {
        message: `agent exceeded ${MAX_ITERATIONS} iterations without calling answer(...)`,
      });
      return res.end();
    }

    // Resolve component_id (the manifest slug used by /c/:id URLs) for
    // each recommendation. Widget links to /c/<id>, not /c/<display-name>.
    // Falls back to last-path-segment if manifest doesn't include an
    // explicit id — same rule as src/lib/componentId.ts in the UI.
    const componentIdOf = (c: ManifestComponent | undefined): string => {
      if (!c) return "";
      if (c.id && c.id.trim()) return c.id.trim();
      const seg = c.path?.replace(/\/+$/, "").split("/").pop()?.trim();
      return seg ?? "";
    };
    if (finalAnswer.recommendations) {
      for (const rec of finalAnswer.recommendations) {
        const comp = componentsByName.get(rec.component_name);
        rec.component_id = componentIdOf(comp);
      }
    }

    // The scaffold script is built from the answer itself (see _scaffold.ts), so it always matches
    // the YAML shown; deploy steps the model wrote (when asked to deploy) run after it.
    if (includeShell && finalAnswer.recommendations?.some((r) => r.defs_snippet?.trim())) {
      const scaffold = buildScaffold({
        projectName: originalIntent(priorConversation) || intent,
        intent: priorConversation ? `${originalIntent(priorConversation)}\n${intent}` : intent,
        summary: finalAnswer.summary,
        recommendations: finalAnswer.recommendations,
        assumptions: finalAnswer.assumptions,
        manifest: manifest.components,
      });
      const deploy = (finalAnswer.shell_script || "").trim();
      finalAnswer.shell_script = /\bdg plus\b|gh repo create/.test(deploy)
        ? `${scaffold.replace(/\necho "✓ [^\n]*\n?$/, "\n")}\n# ---- Deploy (written by the agent) ----\n${deploy.replace(/^#!.*\n/, "")}\n`
        : scaffold;
    }

    // Build the replayable history for a follow-up question. `messages`
    // currently ends with the assistant turn that called `answer(...)` —
    // a dangling tool_use with no tool_result, which the API will reject
    // if a plain user turn follows it directly. Swap that last turn for a
    // clean text-only recap (summary + what got recommended) instead of
    // replaying the raw tool_use block; every earlier tool call in this
    // turn already has its matching tool_result, so only the last entry
    // needs this treatment.
    const recapParts = [
      finalAnswer.summary,
      finalAnswer.recommendations?.length
        ? `Recommended: ${finalAnswer.recommendations.map((r) => r.component_name).join(", ")}.`
        : null,
      finalAnswer.walkthroughs?.length
        ? `Walkthroughs cited: ${finalAnswer.walkthroughs.map((w) => w.slug).join(", ")}.`
        : null,
      finalAnswer.clarifying_questions?.length
        ? `I asked before writing final YAML:\n${finalAnswer.clarifying_questions
            .map((q, i) => `${i + 1}. ${q.question} (${q.why}${q.default ? `; default: ${q.default}` : ""})`)
            .join("\n")}\nDraft snippets used <placeholder: ...> for these. When the user answers, write the final defs.yaml with their answers and the defaults for anything they skipped.`
        : null,
      (() => {
        const dash = finalAnswer.recommendations?.find((r) => /html_dashboard|pdf_report|static_site\b(?!_)/i.test(r.component_name));
        const parts: string[] = [];
        if (dash?.defs_snippet) parts.push(`${dash.component_name} defs.yaml I gave:\n${dash.defs_snippet}`);
        if (finalAnswer.preview) {
          parts.push(
            `Preview I showed (when the user asks for a different look, re-send it with only the style changed, and update the defs_snippet to match): ${JSON.stringify(finalAnswer.preview).slice(0, 12000)}`,
          );
        }
        return parts.length ? parts.join("\n") : null;
      })(),
    ].filter(Boolean);
    const conversationForClient: Anthropic.MessageParam[] = [
      ...messages.slice(0, -1),
      { role: "assistant", content: recapParts.join(" ") || "(recommendation provided)" },
    ];

    emit("answer", {
      ...finalAnswer,
      conversation: conversationForClient,
      meta: {
        model,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cache_read_tokens: cacheReadTokens,
        cache_write_tokens: cacheWriteTokens,
        manifest_total: manifest.components.length,
        playbooks_matched: playbooks.map((p) => p.name),
        fetches_reused: fetchesReused,
        schemas_fetched: schemasFetched,
        readmes_fetched: readmesFetched,
        walkthroughs_fetched: walkthroughsFetched,
        readme_searches: readmeSearches,
        skill_refs_fetched: skillRefsFetched,
        effort,
        claude_calls: claudeCalls,
        // Rough share of output_tokens that is the answer itself (about 3.5 characters a token);
        // the rest is thinking and the earlier fetch turns.
        answer_tokens_est: Math.round(JSON.stringify(finalAnswer).length / 3.5),
        elapsed_ms: Date.now() - startedAt,
      },
    });
    res.end();
  } catch (e: any) {
    console.error("dcc-agent error", e);
    // If we already switched to SSE headers, emit an error event; else
    // fall back to a JSON error (only happens on very early failures).
    try {
      emit("error", { message: e?.message || String(e) });
      res.end();
    } catch {
      res.status(500).json({ error: e?.message || String(e) });
    }
  }
}
