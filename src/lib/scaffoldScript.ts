// "Generate scaffold command": built in the browser from an answer's own recommendations (install command +
// defs.yaml per component), so the button is instant and never re-asks the agent for the whole answer.

export type ScaffoldRec = {
  component_name: string;
  component_id?: string;
  install_command: string;
  defs_snippet: string;
};

import classIds from "./componentClassIds.json";

const CLI = "uvx --from dagster-community-components-cli";

/** Component ids for every community component a snippet's `type:` lines name. A recommendation's YAML often
 *  wires in helpers (a filter, a cron schedule, a parser) that aren't recommendations of their own, and the
 *  project fails to load unless those are installed too. */
function yamlTypeIds(snippet: string): string[] {
  const ids: string[] = [];
  for (const m of snippet.matchAll(/^\s*type\s*:\s*["']?dagster_(?:community_components|component_templates)\.(?:[\w.]+\.)?([A-Z]\w*)\b/gm)) {
    const cls = m[1];
    ids.push((classIds as Record<string, string>)[cls] ?? cls.replace(/Component$/, "").replace(/(?<=[a-z0-9])(?=[A-Z])|(?<=[A-Z])(?=[A-Z][a-z])/g, "_").toLowerCase());
  }
  return ids;
}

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

/** One install line per component. The agent sometimes chains several ("dagster-component add a && dagster-component
 *  add b"): each part gets the uvx prefix, or only the first would run. */
function installLines(rec: ScaffoldRec): string[] {
  const parts = rec.install_command.split(/&&|;|\n/).map((c) => c.trim()).filter(Boolean);
  const ids = parts.map((c) => /dagster-component\s+add\s+([\w.@-]+)/.exec(c)?.[1]).filter((x): x is string => Boolean(x));
  return (ids.length ? ids : [componentId(rec)]).map((id) => `add_component ${id}`);
}

/** Install lines for the recommendations, then for any other component their YAML names, each id once. */
function installAll(recs: ScaffoldRec[]): string[] {
  const lines = [...new Set(recs.flatMap(installLines))];
  const have = new Set(lines.map((l) => l.replace(/^add_component /, "").replace(/@.*$/, "")));
  for (const id of recs.flatMap((r) => yamlTypeIds(r.defs_snippet))) {
    if (!have.has(id)) { have.add(id); lines.push(`add_component ${id}`); }
  }
  return lines;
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

/** The components are installed as files in this project, so point `type:` at the local copies (the CLI
 *  re-exports each class from src/<pkg>/components/) rather than the PyPI package, which isn't installed. */
function localTypes(snippet: string, pkg: string): string {
  return snippet.replace(/^(\s*type\s*:\s*["']?)dagster_(?:community_components|component_templates)\.(?:[\w.]+\.)?([A-Z]\w*)\b/gm, `$1${pkg}.components.$2`);
}

/** YAML 1.1 (what Dagster's loader follows) reads a bare `on:`, `off:`, `yes:` or `no:` key as a boolean, so a
 *  component field named `on` (dataframe_join, lookup, document_merger) arrives as `True` and fails validation.
 *  Quote those keys. */
function quoteBooleanKeys(snippet: string): string {
  return snippet.replace(/^(\s*)(on|off|yes|no|On|Off|Yes|No|ON|OFF|YES|NO)(\s*):(?=\s|$)/gm, '$1"$2"$3:');
}

const pkgName = (project: string) => project.replace(/[^a-z0-9_]/gi, "_").replace(/^_+|_+$/g, "").toLowerCase() || "my_project";

/** create-dagster, component installs and one defs.yaml per component. Returns the lines and the env vars read. */
function scaffoldBody(recs: ScaffoldRec[], pkg: string): { lines: string[]; vars: string[] } {
  const taken = new Set<string>();
  const lines = [
    `uvx create-dagster project ${pkg} --uv-sync`,
    `cd ${pkg}`,
    "",
    "# 1. Install each component: copy the template into src/<pkg>/components/<id>/ and add its pip",
    "#    dependencies to pyproject.toml (so a Dagster+ build gets them too). The CLI also writes an example",
    "#    defs.yaml for each; that's removed, because step 2 writes this project's own configuration.",
    "add_component() {",
    `  ${CLI} dagster-component add "$1" --auto-install --no-install`,
    '  local id="${1%@*}"',
    `  local req="src/${pkg}/components/$id/requirements.txt"`,
    `  if [ -f "$req" ] && grep -qE '^[^#[:space:]]' "$req"; then uv add -q -r "$req"; fi`,
    `  rm -rf "src/${pkg}/defs/$id"`,
    "}",
    ...installAll(recs),
  ];
  const withYaml = recs.filter((r) => r.defs_snippet.trim());
  if (withYaml.length) {
    lines.push("", "# 2. Configure them: one defs.yaml per component");
    for (const r of withYaml) {
      const dir = `src/${pkg}/defs/${defsFolder(r, taken)}`;
      lines.push(`mkdir -p ${dir}`, `cat > ${dir}/defs.yaml <<'YAML'`, quoteBooleanKeys(localTypes(r.defs_snippet, pkg)).trimEnd(), "YAML", "");
    }
  }
  return { lines, vars: envVars(withYaml.map((r) => r.defs_snippet)) };
}

export function buildScaffoldScript(recs: ScaffoldRec[], project = "my_project"): string {
  const { lines: body, vars } = scaffoldBody(recs, pkgName(project));
  const lines = [
    "#!/usr/bin/env bash",
    "# Scaffold a new Dagster project with the recommended components. Needs uv (https://docs.astral.sh/uv/).",
    "set -euo pipefail",
    "export PYTHONUTF8=1  # the component CLI prints ✓/✗, which a Windows console's default code page can't encode",
    "",
    ...body,
  ];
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

export type DeployOptions = { repo: string; org: string; kind: "serverless" | "hybrid" };

/** "Deploy to Dagster+": the scaffold, then a GitHub repo and the Dagster+ GitHub Actions deploy. Order matters:
 *  main is pushed WITHOUT the deploy workflow, secrets are set, and only then the workflow lands on a branch +
 *  PR, so the first Actions run has its secrets and is a branch deployment. No token ever appears in the script:
 *  gh prompts for each secret. Inputs are validated (they end up in a shell script), else placeholders. */
export function buildDeployScript(recs: ScaffoldRec[], opts: DeployOptions): string {
  const repo = /^[\w.-]+\/[\w.-]+$/.test(opts.repo.trim()) ? opts.repo.trim() : "your-github-user/your-repo";
  const org = /^[\w-]+$/.test(opts.org.trim()) ? opts.org.trim() : "your-dagster-org";
  const pkg = pkgName(repo.split("/")[1]);
  const hybrid = opts.kind === "hybrid";
  const { lines: body, vars } = scaffoldBody(recs, pkg);
  const lines = [
    "#!/usr/bin/env bash",
    `# Build this Dagster project, put it on GitHub (${repo}) and deploy it to Dagster+ (${org}, ${hybrid ? "Hybrid" : "Serverless"}).`,
    "# You need: git, uv and the GitHub CLI signed in (all preinstalled in a GitHub Codespace), and a Dagster+ org",
    hybrid
      ? "# with a running Hybrid agent (Kubernetes, ECS or Docker) and a container registry it can pull from."
      : "# with Serverless enabled (a trial is). Sign up at https://dagster.cloud/signup.",
    "# Untested as a whole: read each step before running it. No token is ever written into this file.",
    "set -euo pipefail",
    "export PYTHONUTF8=1  # the component CLI prints ✓/✗, which a Windows console's default code page can't encode",
    "",
    "# 0. Preflight: stop before changing anything if a tool or login is missing",
    `need() { command -v "$1" >/dev/null 2>&1 || { echo "Missing $1. Get it: $2" >&2; exit 1; }; }`,
    'need git "https://git-scm.com/downloads"',
    'need uv "https://docs.astral.sh/uv/"',
    'need gh "https://cli.github.com"',
    'gh auth status >/dev/null 2>&1 || { echo "Run: gh auth login" >&2; exit 1; }',
    `REPO="${repo}"`,
    `ORG="${org}"`,
    'if gh repo view "$REPO" >/dev/null 2>&1; then echo "$REPO already exists; pick another name." >&2; exit 1; fi',
    "",
    ...body,
    "# 3. Check that everything loads",
    "uv run dg check defs",
    "",
    "# 4. Put the project on GitHub (main, without the deploy workflow yet)",
    "git init -q -b main",
    "git add -A",
    'git commit -q -m "Dagster project scaffolded from the DCC agent"',
    'gh repo create "$REPO" --private --source . --push',
    "",
    "# 5. Sign in to Dagster+ (opens a browser). In a Codespace without a browser, instead run:",
    '#    uv run dg plus config set --organization "$ORG" --api-token "<a user token>"',
    "uv run dg plus login",
    "",
    "# 6. Secrets for GitHub Actions. gh asks for each value; paste the token printed by the first command.",
    "uv run dg plus create ci-api-token",
    'gh secret set DAGSTER_CLOUD_API_TOKEN --repo "$REPO"',
    'gh variable set DAGSTER_CLOUD_ORGANIZATION --repo "$REPO" --body "$ORG"',
  ];
  if (hybrid) {
    lines.push(
      'read -rp "Container registry (e.g. 123456789.dkr.ecr.us-east-1.amazonaws.com/my-repo): " REGISTRY',
      'gh variable set CONTAINER_REGISTRY --repo "$REPO" --body "$REGISTRY"',
      'gh secret set REGISTRY_USERNAME --repo "$REPO"',
      'gh secret set REGISTRY_PASSWORD --repo "$REPO"',
    );
  }
  lines.push(
    "",
    "# 7. Add the deploy config + workflow on a branch, so the first deploy is a branch deployment",
    "git switch -c dagster-plus-deploy",
    "uv add -q dagster-cloud   # the Dagster+ build requires it",
    ...(hybrid
      ? []
      : [
          "# Serverless loads its own OpenTelemetry layer (protobuf 6.x) first; newer grpcio-health-checking is built",
          "# for protobuf 7 and the code server crash-loops on start. Keep protobuf (and so gRPC) on 6.x.",
          'uv add -q "protobuf>=6,<7"',
          "# Its older typing_extensions also shadows the project's, and anyio 4.15+ imports typing_extensions.sentinel",
          "# (MCP clients and many async SDKs use anyio), so keep anyio below 4.15.",
          'uv add -q "anyio>=4.9,<4.15"',
        ]),
    hybrid
      ? "uv run dg plus deploy configure hybrid --git-provider github   # asks for the agent platform and registry"
      : "uv run dg plus deploy configure serverless --git-provider github",
    "git add -A",
    'git commit -q -m "Deploy to Dagster+ with GitHub Actions"',
    "git push -q -u origin dagster-plus-deploy",
    "gh pr create --fill",
    "",
  );
  if (vars.length) {
    lines.push(
      `echo "Set these in Dagster+ (Deployment > Environment variables) or runs fail even after a green deploy:"`,
      ...vars.map((v) => `echo "  - ${v}"`),
    );
  }
  lines.push(
    `echo "Merge the PR when the branch deployment looks right; main then deploys to production."`,
    "# 8. Watch the deploy (pick the run for the dagster-plus-deploy branch)",
    "gh run watch",
  );
  return lines.join("\n");
}
