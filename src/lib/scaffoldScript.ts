// "Generate scaffold command": built in the browser from an answer's own recommendations (install command +
// defs.yaml per component), so the button is instant and never re-asks the agent for the whole answer.

export type ScaffoldRec = {
  component_name: string;
  component_id?: string;
  install_command: string;
  defs_snippet: string;
};

import classIds from "./componentClassIds.json";
import { askHeader, askLines, askTokens, stopUntilReadyLines, todoLines, type AskToken } from "../../api/_setupShell";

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

/** Env vars the YAML reads (`*_env_var: NAME`, `${NAME}`, `env: NAME`), each with the first component that reads it. */
function envVars(recs: ScaffoldRec[]): [string, string][] {
  const found = new Map<string, string>();
  for (const r of recs) {
    const s = r.defs_snippet;
    const names = [
      ...[...s.matchAll(/_env_var\s*:\s*["']?([A-Z][A-Z0-9_]+)/g)].map((m) => m[1]),
      ...[...s.matchAll(/\$\{([A-Z][A-Z0-9_]+)\}/g)].map((m) => m[1]),
      ...[...s.matchAll(/\benv\s*:\s*["']?([A-Z][A-Z0-9_]{2,})["']?\s*$/gm)].map((m) => m[1]),
    ];
    for (const n of names) if (!found.has(n)) found.set(n, r.component_name);
  }
  return [...found.entries()].sort((a, b) => a[0].localeCompare(b[0]));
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
function scaffoldBody(recs: ScaffoldRec[], pkg: string, assumptions: string[] = []): { lines: string[]; vars: [string, string][]; tokens: AskToken[]; defs: string } {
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
  return { lines, vars: envVars(withYaml), tokens: askTokens(withYaml.map((r) => r.defs_snippet), assumptions), defs: `src/${pkg}/defs` };
}

export function buildScaffoldScript(recs: ScaffoldRec[], project = "my_project", assumptions: string[] = []): string {
  const { lines: body, vars, tokens, defs } = scaffoldBody(recs, pkgName(project), assumptions);
  return [
    "#!/usr/bin/env bash",
    "# Scaffold a new Dagster project with the recommended components. Needs uv (https://docs.astral.sh/uv/).",
    ...askHeader(tokens),
    "# DCC_NO_PROMPT=1 asks nothing; whatever is still needed is listed in SETUP_TODO.md. Nothing missing fails the script.",
    "set -euo pipefail",
    "export PYTHONUTF8=1  # the component CLI prints ✓/✗, which a Windows console's default code page can't encode",
    "",
    ...body,
    ...askLines(tokens, vars, defs),
    "# 3. Check that everything loads",
    "uv run dg check defs",
    ...todoLines(tokens, vars, defs, "local"),
    `if [ "$TODO_LEFT" = 1 ]; then echo "Starting the UI anyway: assets that need the values in SETUP_TODO.md fail until you fill them in."; fi`,
    "uv run dg dev",
  ].join("\n");
}

export type DeployOptions = {
  repo: string;
  org: string;
  kind: "serverless" | "hybrid";
};

/** Sign in to Dagster+ (browser), then copy every env var the YAML reads that has a value (shell or .env) into
 *  Dagster+, so runs don't fail after a green deploy. Values never appear in the script. */
function dagsterPlusLoginAndEnv(vars: [string, string][]): string[] {
  const lines = [
    "# Sign in to Dagster+. This opens a browser; pick your organization there. No account yet? A free trial:",
    "# https://dagster.cloud/signup. Without a browser (e.g. a Codespace), run instead:",
    "#   uv run dg plus config set --organization <your-org> --api-token <a user token from Dagster+ > Settings > Tokens>",
    'if uv run dg plus config view 2>/dev/null | grep -q "^organization: *[A-Za-z0-9]"; then',
    '  echo "Using your Dagster+ sign-in: $(uv run dg plus config view 2>/dev/null | sed -n "s/^organization: *//p")"',
    "elif ! uv run dg plus login; then",
    '  echo "Signing in to Dagster+ didn\'t finish. Run: cd $PWD && uv run dg plus login, then run this script again in a new folder." >&2; exit 1',
    "fi",
  ];
  if (vars.length) {
    lines.push(
      "",
      "# Copy the env vars you gave (in your shell or .env) into Dagster+. Skipped ones go in SETUP_TODO.md.",
      "push_env() {",
      "  local n=$1",
      '  if [ -n "${!n:-}" ] || grep -q "^$n=" .env 2>/dev/null; then',
      '    uv run dg plus create env "$n" --from-local-env --yes >/dev/null && echo "  ✓ $n set in Dagster+" || echo "  ✗ couldn\'t set $n in Dagster+; set it under Deployment > Environment variables"',
      "  fi",
      "}",
      ...vars.map(([n]) => `push_env ${n}`),
    );
  }
  lines.push("");
  return lines;
}

/** Serverless loads its own OpenTelemetry layer (protobuf 6.x) and an older typing_extensions first; pin what
 *  would otherwise crash-loop the code server. */
const SERVERLESS_PINS = [
  "# Serverless loads its own protobuf 6.x first; newer grpcio-health-checking needs protobuf 7 and crash-loops.",
  'uv add -q "protobuf>=6,<7"',
  "# Its older typing_extensions shadows the project's; anyio 4.15+ needs a newer one.",
  'uv add -q "anyio>=4.9,<4.15"',
];

/**
 * "Deploy to Dagster+": one script for people who don't know git or CI. It installs uv if missing, builds the
 * project, asks for what the YAML needs (skips are fine: SETUP_TODO.md lists them), signs in to Dagster+ in the
 * browser and copies the env vars there. Then it picks the route itself:
 *  - Serverless with Docker running here: `dg plus deploy` from this computer. No GitHub.
 *  - otherwise: a private GitHub repo (signing in to GitHub in the browser if needed) whose Actions workflow
 *    builds and deploys. The CI token is piped from `dg` into the repo secret; nobody copies a token.
 * DEPLOY_VIA=docker|github forces a route. No token is ever written into the script; inputs are validated
 * (they end up in a shell script) and asked for when blank.
 */
export function buildDeployScript(recs: ScaffoldRec[], opts: DeployOptions, assumptions: string[] = []): string {
  const hybrid = opts.kind === "hybrid";
  const repoIn = /^[\w.-]+\/[\w.-]+$/.test(opts.repo.trim()) ? opts.repo.trim() : "";
  const org = /^[\w-]+$/.test(opts.org.trim()) ? opts.org.trim() : "";
  const pkg = pkgName(repoIn ? repoIn.split("/")[1] : opts.repo.trim() || "dagster_project");
  const { lines: body, vars, tokens, defs } = scaffoldBody(recs, pkg, assumptions);
  const orgFlag = org ? ` --organization ${org}` : "";
  const deployCmd = `uv run dg plus deploy --agent-type serverless --build-strategy docker --deployment-type full --yes${orgFlag}`;
  return [
    "#!/usr/bin/env bash",
    `# Build this Dagster project and deploy it to Dagster+ (${hybrid ? "Hybrid: your own agent" : "Serverless"}). Run it from an empty folder.`,
    "# You need a Dagster+ organization (free trial: https://dagster.cloud/signup). Everything else is installed or",
    "# signed in to as it goes, in your browser; you never copy a token.",
    hybrid
      ? "# Hybrid also needs a running Dagster+ agent (Kubernetes, ECS or Docker) and a container registry it can pull from."
      : "# With Docker running on this computer it deploys from here; otherwise GitHub builds and deploys it (free account).",
    ...askHeader(tokens),
    "# Anything you skip is listed in SETUP_TODO.md at the end; nothing missing makes the script fail.",
    "set -euo pipefail",
    "export PYTHONUTF8=1  # the component CLI prints ✓/✗, which a Windows console's default code page can't encode",
    `ask_yn() { local a=""; [ -r /dev/tty ] && [ -z "\${DCC_NO_PROMPT:-}" ] && read -rp "$1 [Y/n] " a </dev/tty || true; [ "\${a:-Y}" != n ] && [ "\${a:-Y}" != N ]; }`,
    "",
    "# 0. uv: installs Python and the project's packages",
    "if ! command -v uv >/dev/null 2>&1; then",
    '  echo "This needs uv, a small installer for Python and packages (https://docs.astral.sh/uv/)."',
    "  if ask_yn \"Install uv now?\"; then",
    "    curl -LsSf https://astral.sh/uv/install.sh | sh",
    '    export PATH="$HOME/.local/bin:$HOME/.cargo/bin:$PATH"',
    "  else",
    '    echo "Install uv from https://docs.astral.sh/uv/getting-started/installation/ and run this script again." >&2; exit 1',
    "  fi",
    "fi",
    `[ -e ${pkg} ] && { echo "${pkg} already exists here; run this from another folder." >&2; exit 1; }`,
    "",
    "# 0b. Pick the route",
    hybrid
      ? 'VIA=github   # Hybrid builds an image for your registry in GitHub Actions'
      : 'VIA="${DEPLOY_VIA:-}"\nif [ -z "$VIA" ]; then\n  if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then VIA=docker; else VIA=github; fi\nfi',
    'if [ "$VIA" = github ]; then',
    '  echo "Deploying through GitHub: it keeps the code in a private repo and builds and deploys it for you."',
    '  command -v git >/dev/null 2>&1 || { echo "This needs git: https://git-scm.com/downloads (or run this in a GitHub Codespace, which has everything)." >&2; exit 1; }',
    '  command -v gh >/dev/null 2>&1 || { echo "This needs the GitHub CLI: https://cli.github.com (or run this in a GitHub Codespace, which has everything)." >&2; exit 1; }',
    "  if ! gh auth status >/dev/null 2>&1; then",
    '    echo "Sign in to GitHub (it opens a browser). No account? Sign up free at https://github.com/signup"',
    '    [ -r /dev/tty ] && gh auth login --web --git-protocol https </dev/tty || { echo "Run: gh auth login, then this script again." >&2; exit 1; }',
    "  fi",
    "  gh auth setup-git >/dev/null 2>&1 || true",
    `  REPO="${repoIn}"`,
    '  if [ -z "$REPO" ]; then',
    `    DEFAULT_REPO="$(gh api user -q .login)/${pkg}"`,
    '    r=""; [ -r /dev/tty ] && [ -z "${DCC_NO_PROMPT:-}" ] && read -rp "Name for the new private GitHub repo [$DEFAULT_REPO]: " r </dev/tty || true',
    '    REPO="${r:-$DEFAULT_REPO}"',
    "  fi",
    '  if gh repo view "$REPO" >/dev/null 2>&1; then echo "$REPO already exists on GitHub; run again and pick another name." >&2; exit 1; fi',
    "fi",
    "",
    ...body,
    ...askLines(tokens, vars, defs),
    "# 3. Check that everything loads",
    "uv run dg check defs",
    "",
    "# 4. Packages the Dagster+ build needs",
    "uv add -q dagster-cloud",
    ...(hybrid ? [] : SERVERLESS_PINS),
    "",
    "# 5. Sign in to Dagster+ and copy env vars there",
    ...dagsterPlusLoginAndEnv(vars),
    "# 6. What is still missing (SETUP_TODO.md), checked before deploying",
    ...todoLines(tokens, vars, defs, "dagster-plus"),
    ...stopUntilReadyLines(defs),
    "# 7. Deploy",
    'if [ "$VIA" = docker ]; then',
    "  # Builds an image with Docker and uploads it to your Dagster+ prod deployment (a few minutes).",
    `  ${deployCmd}`,
    "else",
    "  # A private repo with a GitHub Actions workflow that deploys every push to main (and gives each pull",
    "  # request its own branch deployment). Secrets are set before the first push, so the first run has them.",
    "  git init -q -b main   # the deploy setup below needs a git repo",
    "  git config core.autocrlf false",
    hybrid
      ? "  uv run dg plus deploy configure hybrid --git-provider github   # asks for the agent platform and registry"
      : "  uv run dg plus deploy configure serverless --git-provider github",
    '  printf ".env\\n" >> .gitignore   # your keys stay on this computer',
    "  git add -A",
    '  git commit -q -m "Dagster project from the DCC agent"',
    '  gh repo create "$REPO" --private',
    '  uv run dg plus create ci-api-token --description "GitHub Actions deploys for $REPO" | gh secret set DAGSTER_CLOUD_API_TOKEN --repo "$REPO"',
    ...(hybrid
      ? [
          '  read -rp "Container registry (e.g. 123456789.dkr.ecr.us-east-1.amazonaws.com/my-repo): " REGISTRY </dev/tty',
          '  gh variable set CONTAINER_REGISTRY --repo "$REPO" --body "$REGISTRY"',
          '  gh secret set REGISTRY_USERNAME --repo "$REPO"',
          '  gh secret set REGISTRY_PASSWORD --repo "$REPO"',
        ]
      : []),
    '  git remote add origin "https://github.com/$REPO.git"',
    "  git push -q -u origin main",
    '  echo "Pushed to https://github.com/$REPO. GitHub is building and deploying it now (about 5 minutes):"',
    '  echo "  https://github.com/$REPO/actions"',
    "fi",
    "",
    'if [ "$TODO_LEFT" = 1 ]; then echo "Runs that need the values in SETUP_TODO.md fail until you set them (keys: Dagster+ > Deployment > Environment variables)."; fi',
    'if [ "$VIA" = docker ]; then',
    '  echo "✓ Deployed. Open Dagster+ (https://dagster.cloud) to see it."',
    `  echo "To redeploy after changes: cd $PWD && ${deployCmd}"`,
    "else",
    '  echo "When the GitHub run is green, open Dagster+ (https://dagster.cloud) to see it. To change it later, push to main."',
    '  if [ -r /dev/tty ] && [ -z "${DCC_NO_PROMPT:-}" ]; then sleep 5; gh run watch --repo "$REPO" || true; fi',
    "fi",
  ].join("\n");
}
