/**
 * Builds a ready-to-run scaffold script from an agent answer: it creates the project, installs the
 * registry package plus every recommended component's pip dependencies (from the manifest), writes
 * each defs_snippet verbatim to its own defs.yaml, asks for each env var the YAML names (saved to
 * .env; secrets read hidden), and runs `dg check defs`.
 *
 * Deterministic on purpose: the model doesn't spend output tokens on it, and the script always
 * matches the YAML the answer shows.
 */

export type ScaffoldRec = { component_name: string; component_id?: string; defs_snippet: string };
export type ScaffoldManifestEntry = { id?: string; component_type?: string; dependencies?: { pip?: string[] } };

const SECRET = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|PRIVATE|CREDENTIAL|DSN|_URL|_URI|CONNECTION)/;

/** Env var names a snippet reads: values of *_env / *_env_var(s) keys and {{ env.X }} / env("X") templates. */
export function envVarsIn(yaml: string): string[] {
  const names = new Set<string>();
  for (const m of yaml.matchAll(/^\s*-?\s*[A-Za-z0-9_]*env(?:_var)?s?\s*:\s*["']?([A-Z][A-Z0-9_]{2,})["']?\s*$/gm)) names.add(m[1]);
  for (const m of yaml.matchAll(/^\s*-\s*["']?([A-Z][A-Z0-9_]{2,})["']?\s*$/gm)) {
    // list items under an *_env_vars: key
    const before = yaml.slice(0, m.index ?? 0).split("\n").reverse().find((l) => /:\s*$/.test(l));
    if (before && /env_vars?\s*:\s*$/.test(before)) names.add(m[1]);
  }
  for (const m of yaml.matchAll(/env(?:\.|\(\s*["'])([A-Z][A-Z0-9_]{2,})/g)) names.add(m[1]);
  return [...names];
}

const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "") || "component";

const DBT_PROFILES: Record<string, string> = {
  "dbt-duckdb": `      type: duckdb\n      path: "{{ env_var('DBT_DUCKDB_PATH', 'dbt.duckdb') }}"`,
  "dbt-snowflake": [
    "      type: snowflake",
    "      account: \"{{ env_var('SNOWFLAKE_ACCOUNT', 'my_account') }}\"",
    "      user: \"{{ env_var('SNOWFLAKE_USER', 'my_user') }}\"",
    "      password: \"{{ env_var('SNOWFLAKE_PASSWORD', '') }}\"",
    "      role: \"{{ env_var('SNOWFLAKE_ROLE', 'TRANSFORMER') }}\"",
    "      database: \"{{ env_var('SNOWFLAKE_DATABASE', 'ANALYTICS') }}\"",
    "      warehouse: \"{{ env_var('SNOWFLAKE_WAREHOUSE', 'TRANSFORMING') }}\"",
    "      schema: \"{{ env_var('DBT_SCHEMA', 'analytics') }}\"",
    "      threads: 4",
  ].join("\n"),
  "dbt-bigquery": [
    "      type: bigquery",
    "      method: oauth",
    "      project: \"{{ env_var('DBT_BIGQUERY_PROJECT', 'my-gcp-project') }}\"",
    "      dataset: \"{{ env_var('DBT_SCHEMA', 'analytics') }}\"",
    "      threads: 4",
  ].join("\n"),
  "dbt-postgres": [
    "      type: postgres",
    "      host: \"{{ env_var('DBT_PG_HOST', 'localhost') }}\"",
    "      user: \"{{ env_var('DBT_PG_USER', 'postgres') }}\"",
    "      password: \"{{ env_var('DBT_PG_PASSWORD', '') }}\"",
    "      port: 5432",
    "      dbname: \"{{ env_var('DBT_PG_DBNAME', 'postgres') }}\"",
    "      schema: \"{{ env_var('DBT_SCHEMA', 'analytics') }}\"",
    "      threads: 4",
  ].join("\n"),
  "dbt-databricks": [
    "      type: databricks",
    "      host: \"{{ env_var('DATABRICKS_HOST', 'example.cloud.databricks.com') }}\"",
    "      http_path: \"{{ env_var('DATABRICKS_HTTP_PATH', '/sql/1.0/warehouses/abc') }}\"",
    "      token: \"{{ env_var('DATABRICKS_TOKEN', '') }}\"",
    "      schema: \"{{ env_var('DBT_SCHEMA', 'analytics') }}\"",
    "      threads: 4",
  ].join("\n"),
};

/** dbt project folders the YAML points at (`project: '{{ project_root }}/dbt'`) and the adapter to install. */
export function dbtNeeds(snippets: string[], deps: Set<string>): { dirs: string[]; adapter?: string } {
  const all = snippets.join("\n");
  const dirs = new Set<string>();
  for (const s of snippets) {
    if (!/\btype:\s*["']?[\w.]*Dbt(Project|Cloud)?\w*Component/.test(s)) continue;
    const m = s.match(/^\s*project(?:_dir)?:\s*["']?\{\{\s*project_root\s*\}\}\/([\w./-]+?)["']?\s*$/m);
    if (m) dirs.add(m[1].replace(/\/+$/, ""));
  }
  if (!dirs.size) return { dirs: [] };
  if ([...deps].some((d) => /^dbt-(?!core)/.test(d))) return { dirs: [...dirs] };
  const hay = (all + " " + [...deps].join(" ")).toLowerCase();
  const adapter = /bigquery|dagster-gcp/.test(hay)
    ? "dbt-bigquery"
    : /snowflake/.test(hay)
      ? "dbt-snowflake"
      : /databricks/.test(hay)
        ? "dbt-databricks"
        : /postgres|neon/.test(hay)
          ? "dbt-postgres"
          : "dbt-duckdb";
  return { dirs: [...dirs], adapter };
}

export function buildScaffold(opts: {
  projectName: string;
  intent: string;
  summary?: string;
  recommendations: ScaffoldRec[];
  assumptions?: string[];
  manifest: ScaffoldManifestEntry[];
}): string {
  const byId = new Map(opts.manifest.filter((c) => c.id).map((c) => [c.id as string, c]));
  const byType = new Map(opts.manifest.filter((c) => c.component_type).map((c) => [c.component_type as string, c]));
  const recs = opts.recommendations.filter((r) => /\btype:\s*\S/.test(r.defs_snippet || ""));

  const deps = new Set<string>();
  const envs = new Map<string, string>(); // name -> first component that reads it
  const dirs = new Map<string, number>();
  const files: { dir: string; yaml: string }[] = [];
  for (const r of recs) {
    const types = [...r.defs_snippet.matchAll(/\btype:\s*["']?([\w.]+)/g)].map((m) => m[1]);
    const entries = [byId.get(r.component_id || ""), ...types.map((t) => byType.get(t))].filter(Boolean) as ScaffoldManifestEntry[];
    for (const e of entries) for (const d of e.dependencies?.pip ?? []) if (!/^dagster\s*([<>=~!]|$)/.test(d)) deps.add(d); // skip dagster itself, keep dagster-dbt etc.
    for (const n of envVarsIn(r.defs_snippet)) if (!envs.has(n)) envs.set(n, r.component_name);
    let dir = slug(r.component_id || r.component_name);
    const seen = dirs.get(dir) ?? 0;
    dirs.set(dir, seen + 1);
    if (seen) dir = `${dir}_${seen + 1}`;
    files.push({ dir, yaml: r.defs_snippet.trim() });
  }

  // `__ASK_<NAME>__` marks a value only the user knows (see the agent's "Values the user doesn't know yet").
  const asks = [...new Set(files.flatMap((f) => f.yaml.match(/__ASK_[A-Z0-9_]+__/g) ?? []))].sort();
  const askNote = (tok: string) => {
    const bullet = (opts.assumptions ?? []).find((a) => a.includes(tok)) ?? "";
    const m = new RegExp(`${tok}\\s*[:=(-]?\\s*([^;,]+)`).exec(bullet);
    const human = tok.slice(6, -2).toLowerCase().replace(/_/g, " ");
    return (m?.[1] ?? human).replace(/[)\s.]+$/, "").slice(0, 120) || human;
  };

  const dbt = dbtNeeds(files.map((f) => f.yaml), deps);
  if (dbt.adapter) deps.add(dbt.adapter);
  const adapterKey = dbt.adapter ?? [...deps].find((d) => DBT_PROFILES[d]) ?? "dbt-duckdb";

  const STOP = new Set("a an the and or of to for in on at by with from into every each our my we i build create make set up setup dagster pipeline pipelines that which when new please using use add".split(" "));
  const words = opts.projectName.toLowerCase().match(/[a-z0-9]+/g)?.filter((w) => !STOP.has(w) && w.length > 1) ?? [];
  const project = slug(words.slice(0, 3).join("_")).slice(0, 40) || "my_project";
  const comment = (text: string) =>
    text
      .split("\n")
      .flatMap((l) => (l.match(/.{1,96}(\s|$)|\S+/g) ?? [""]).map((x) => `# ${x.trimEnd()}`.trimEnd()))
      .join("\n");
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

  const out: string[] = [];
  out.push("#!/usr/bin/env bash");
  out.push(comment(`Scaffold built by the DCC agent (dagster-component-ui.vercel.app/dcc-agent) from this request:`));
  out.push(comment(opts.intent.trim().slice(0, 1200)));
  if (opts.summary) out.push("#", comment(opts.summary));
  if (opts.assumptions?.length) {
    out.push("#", "# Before the first run, check these assumptions:");
    for (const a of opts.assumptions) out.push(comment(`- ${a}`));
  }
  if (asks.length) {
    out.push("#", "# !!! Values you still need to provide (the script asks for each; Enter leaves it unfilled):");
    for (const t of asks) out.push(comment(`!!!   ${t}: ${askNote(t)}`));
    out.push("#   Or set them first, e.g. ASK_SLACK_CHANNEL_ID=C0123 bash this_script.sh");
  }
  out.push(
    "#",
    "# Usage: bash this_script.sh [project_dir]",
    "#   DCC_NO_PROMPT=1      don't ask for env vars (set them in .env later)",
    "#   DCC_PACKAGE=<spec>   install dagster-community-components from <spec> (a version pin, git URL or wheel)",
    "set -euo pipefail",
    "",
    `PROJECT="\${1:-${project}}"`,
    `fail() { echo "✗ $*" >&2; exit 1; }`,
    `command -v uv >/dev/null 2>&1 || fail "uv is required: https://docs.astral.sh/uv/getting-started/installation/"`,
    `[ -e "$PROJECT" ] && fail "$PROJECT already exists; pass another directory name"`,
    `case "$PROJECT" in [a-zA-Z]*) ;; *) fail "the project name must start with a letter: $PROJECT" ;; esac`,
    "",
    `uvx create-dagster@latest project "$PROJECT" --uv-sync`,
    `cd "$PROJECT"`,
    `uv add "\${DCC_PACKAGE:-dagster-community-components}"${[...deps].sort().map((d) => ` ${q(d)}`).join("")}`,
    `DEFS=$(ls -d src/*/defs | head -1)`,
    "",
  );
  for (const dir of dbt.dirs) {
    out.push(
      `# A starter dbt project so the definitions load. Replace it with your own: put your dbt project in ./${dir}`,
      `# (or change the component's project: path). Connection settings come from the env vars in ${dir}/profiles.yml.`,
      `if [ ! -f ${q(dir + "/dbt_project.yml")} ]; then`,
      `  mkdir -p ${q(dir + "/models")}`,
      `  cat > ${q(dir + "/dbt_project.yml")} <<'DCC_DBT'`,
      "name: dcc_starter",
      "version: '1.0.0'",
      "profile: dcc_starter",
      "model-paths: [models]",
      "DCC_DBT",
      `  cat > ${q(dir + "/profiles.yml")} <<'DCC_DBT'`,
      "dcc_starter:",
      "  target: dev",
      "  outputs:",
      "    dev:",
      DBT_PROFILES[adapterKey] ?? DBT_PROFILES["dbt-duckdb"],
      "DCC_DBT",
      `  cat > ${q(dir + "/models/example_model.sql")} <<'DCC_DBT'`,
      "select 1 as id",
      "DCC_DBT",
      "fi",
      "",
    );
  }
  for (const f of files) {
    out.push(`mkdir -p "$DEFS/${f.dir}"`, `cat > "$DEFS/${f.dir}/defs.yaml" <<'DCC_YAML'`, f.yaml, "DCC_YAML", "");
  }
  if (asks.length) {
    out.push(
      "# Values only you know. Each one is asked for once (or read from ASK_<NAME> in your shell) and written",
      "# into the YAML. Anything you skip stays as __ASK_<NAME>__ and is listed at the end.",
      `fill() {`,
      `  local token=$1 what=$2 name=\${1#__} v="" f c`,
      `  name=\${name%__}`,
      `  v=\${!name:-}`,
      `  if [ -z "$v" ] && [ -z "\${DCC_NO_PROMPT:-}" ] && [ -r /dev/tty ]; then read -rp "$what (Enter to fill in later): " v </dev/tty; fi`,
      `  [ -z "$v" ] && return 0`,
      `  for f in "$DEFS"/*/defs.yaml; do`,
      `    grep -q "$token" "$f" || continue`,
      `    c=$(cat "$f"; printf x); c=\${c%x}`,
      `    printf '%s' "\${c//"$token"/"$v"}" > "$f"`,
      `  done`,
      `}`,
    );
    for (const t of asks) out.push(`fill ${t} ${q(askNote(t))}`);
    out.push("");
  }
  if (envs.size) {
    out.push(
      "# Env vars the YAML reads. Each one not already set in your shell or .env is asked for once and",
      "# saved to .env (keep .env out of git). In Dagster+, set them under Deployment -> Environment variables.",
      "touch .env",
      `ask() {`,
      `  local name=$1 what=$2 secret=$3 v=""`,
      `  if [ -n "\${!name:-}" ] || grep -q "^$name=" .env; then return; fi`,
      `  if [ -n "\${DCC_NO_PROMPT:-}" ] || [ ! -r /dev/tty ]; then echo "  - set $name in .env ($what)"; return; fi`,
      `  if [ "$secret" = 1 ]; then read -rsp "$name ($what, input hidden, Enter to skip): " v </dev/tty; echo; else read -rp "$name ($what, Enter to skip): " v </dev/tty; fi`,
      `  [ -n "$v" ] && printf '%s=%s\\n' "$name" "$v" >> .env || true`,
      `}`,
    );
    for (const [n, comp] of envs) out.push(`ask ${n} ${q(`used by ${comp}`)} ${SECRET.test(n) ? 1 : 0}`);
    out.push("");
  }
  out.push(`uv run dg check defs`);
  if (asks.length) {
    out.push(
      `LEFT=$(grep -rn "__ASK_[A-Z0-9_]*__" "$DEFS" || true)`,
      `if [ -n "$LEFT" ]; then`,
      `  echo`,
      `  echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"`,
      `  echo "!!  NOT READY TO RUN: these values still need filling in"`,
      `  echo "$LEFT" | sed "s|^|!!    $PROJECT/|"`,
      `  echo "!!  dg check defs passes with them, but runs will fail until you replace"`,
      `  echo "!!  each __ASK_<NAME>__ in the files above with the real value."`,
      `  echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"`,
      `  exit 0`,
      `fi`,
    );
  }
  out.push(`echo "✓ $PROJECT is ready. Start it with: cd $PROJECT && uv run dg dev"`, "");
  return out.join("\n");
}
