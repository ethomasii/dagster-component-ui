// "Generate scaffold command": built in the browser from an answer's own recommendations (install command +
// defs.yaml per component), so the button is instant and never re-asks the agent for the whole answer.

export type ScaffoldRec = {
  component_name: string;
  component_id?: string;
  install_command: string;
  defs_snippet: string;
};

const CLI = "uvx --from dagster-community-components-cli";

/** Folder-safe slug: the snippet's asset/resource/sensor/schedule name, else the component id. */
function defsFolder(rec: ScaffoldRec, taken: Set<string>): string {
  const named = /^\s*(asset_name|resource_key|sensor_name|schedule_name|job_name)\s*:\s*["']?([\w.-]+)/m.exec(rec.defs_snippet);
  const base = (named?.[2] ?? componentId(rec)).toLowerCase().replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "") || "component";
  let name = base;
  for (let i = 2; taken.has(name); i++) name = `${base}_${i}`;
  taken.add(name);
  return name;
}

function componentId(rec: ScaffoldRec): string {
  const m = /dagster-component\s+add\s+([\w.@-]+)/.exec(rec.install_command);
  return m?.[1] ?? rec.component_id ?? rec.component_name.toLowerCase().replace(/[^a-z0-9]+/g, "_");
}

function installLine(rec: ScaffoldRec): string {
  const cmd = rec.install_command.trim();
  if (/^dagster-component\s+add\s/.test(cmd)) return `${CLI} ${cmd}`;
  if (/dagster-component\s+add\s/.test(cmd)) return cmd;
  return `${CLI} dagster-component add ${componentId(rec)}`;
}

/** Env vars the YAML reads (`*_env_var: NAME`, `${NAME}`, `env: NAME`), for the closing checklist. */
function envVars(snippets: string[]): string[] {
  const found = new Set<string>();
  for (const s of snippets) {
    for (const m of s.matchAll(/_env_var\s*:\s*["']?([A-Z][A-Z0-9_]+)/g)) found.add(m[1]);
    for (const m of s.matchAll(/\$\{([A-Z][A-Z0-9_]+)\}/g)) found.add(m[1]);
    for (const m of s.matchAll(/\benv\s*:\s*["']?([A-Z][A-Z0-9_]{2,})["']?\s*$/gm)) found.add(m[1]);
  }
  return [...found].sort();
}

export function buildScaffoldScript(recs: ScaffoldRec[], project = "my_project"): string {
  const pkg = project.replace(/[^a-z0-9_]/gi, "_").toLowerCase();
  const taken = new Set<string>();
  const lines = [
    "#!/usr/bin/env bash",
    "# Scaffold a new Dagster project with the recommended components. Needs uv (https://docs.astral.sh/uv/).",
    "set -euo pipefail",
    "",
    `uvx create-dagster project ${pkg} --uv-sync`,
    `cd ${pkg}`,
    "",
    "# 1. Install each component (copies the template into components/ and adds its pip dependencies)",
    ...recs.map(installLine),
  ];
  const withYaml = recs.filter((r) => r.defs_snippet.trim());
  if (withYaml.length) {
    lines.push("", "# 2. Configure them: one defs.yaml per component");
    for (const r of withYaml) {
      const dir = `src/${pkg}/defs/${defsFolder(r, taken)}`;
      lines.push(`mkdir -p ${dir}`, `cat > ${dir}/defs.yaml <<'YAML'`, r.defs_snippet.trimEnd(), "YAML", "");
    }
  }
  const vars = envVars(withYaml.map((r) => r.defs_snippet));
  lines.push("# 3. Check that everything loads, then open the UI", "uv run dg check defs");
  if (vars.length) {
    lines.push(
      "",
      `echo "Set these before running (locally: export or a .env file; Dagster+: Deployment > Environment variables):"`,
      ...vars.map((v) => `echo "  - ${v}"`),
    );
  }
  lines.push("uv run dg dev");
  return lines.join("\n");
}
