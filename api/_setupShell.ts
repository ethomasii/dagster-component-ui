/**
 * Shell snippets shared by every generated setup script (the agent's "Include scaffold script", the widget's
 * "Generate scaffold command" and "Deploy to Dagster+"), so they treat missing values the same way:
 *
 *  - `__ASK_<NAME>__` tokens (values only the user knows) are asked for once, or read from ASK_<NAME> in the
 *    shell, and written into every defs.yaml. Skipped ones stay as tokens.
 *  - Env vars the YAML reads are asked for once and saved to .env (secrets with hidden input). Skipped ones stay unset.
 *  - Nothing missing ever fails the script. At the end, SETUP_TODO.md lists what is still needed (with what each
 *    value is and where it goes), and a loud box points at it.
 *
 * Pure string building, no dependencies: imported by api/_scaffold.ts and src/lib/scaffoldScript.ts.
 */

export type AskToken = { token: string; what: string };

const TOKEN_RE = /__ASK_[A-Z0-9_]+__/g;
const SECRET = /(KEY|TOKEN|SECRET|PASSWORD|PASSWD|PRIVATE|CREDENTIAL|DSN|_URL|_URI|CONNECTION)/;

/** Shell single-quote. */
export const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** Every `__ASK_<NAME>__` token in the snippets, with what it is: taken from the assumption that names it
 *  ("__ASK_X__: the channel ID, at the bottom of ..."), else the token's own words. */
export function askTokens(snippets: string[], assumptions: string[] = []): AskToken[] {
  const tokens = [...new Set(snippets.flatMap((s) => s.match(TOKEN_RE) ?? []))].sort();
  return tokens.map((token) => {
    const human = token.slice(6, -2).toLowerCase().replace(/_/g, " ");
    const bullet = assumptions.find((a) => a.includes(token)) ?? "";
    const m = new RegExp(`${token}\\s*[:=(-]?\\s*([^;]+)`).exec(bullet);
    const what = (m?.[1] ?? "").replace(/__ASK_[A-Z0-9_]+__.*$/, "").replace(/[)\s.,]+$/, "").trim().slice(0, 160);
    return { token, what: what || human };
  });
}

/** Header comment lines naming the tokens, so they show at the top of the script too. */
export function askHeader(tokens: AskToken[]): string[] {
  if (!tokens.length) return [];
  return [
    "#",
    "# !!! Values you still need to provide. The script asks for each (Enter leaves it for later, it won't fail):",
    ...tokens.map((t) => `# !!!   ${t.token}: ${t.what}`),
    "#   Or set them first, e.g. ASK_SLACK_CHANNEL_ID=C0123 bash this_script.sh",
  ];
}

/**
 * fill() for tokens and ask() for env vars, then one call per token and env var. Run after the defs.yaml files
 * exist and from the project directory. `defsDir` is a shell expression for the defs folder ("$DEFS").
 * `envVars`: name -> which component reads it.
 */
export function askLines(tokens: AskToken[], envVars: [string, string][], defsDir: string): string[] {
  const out: string[] = [];
  out.push(
    "# Ask once for what the YAML still needs. Enter skips; nothing skipped makes this script fail, it's listed",
    "# in SETUP_TODO.md at the end. DCC_NO_PROMPT=1 asks nothing.",
    "touch .env",
    `can_ask() { [ -z "\${DCC_NO_PROMPT:-}" ] && [ -r /dev/tty ]; }`,
  );
  if (tokens.length) {
    out.push(
      "# fill TOKEN WHAT: a value only you know, written into every defs.yaml (or read from ASK_<NAME>).",
      `fill() {`,
      `  local token=$1 what=$2 name=\${1#__} v="" f c`,
      `  name=\${name%__}`,
      `  v=\${!name:-}`,
      `  if [ -z "$v" ] && can_ask; then read -rp "$what (Enter to fill in later): " v </dev/tty; fi`,
      `  [ -z "$v" ] && return 0`,
      `  for f in $(grep -rl "$token" ${defsDir} 2>/dev/null); do`,
      `    c=$(cat "$f"; printf x); c=\${c%x}`,
      `    printf '%s' "\${c//"$token"/"$v"}" > "$f"`,
      `  done`,
      `}`,
      ...tokens.map((t) => `fill ${t.token} ${shq(t.what)}`),
    );
  }
  if (envVars.length) {
    out.push(
      "# ask NAME WHAT SECRET: an env var, saved to .env (keep .env out of git). In Dagster+ it is set for you by",
      "# the deploy script, or under Deployment > Environment variables.",
      `ask() {`,
      `  local name=$1 what=$2 secret=$3 v=""`,
      `  if [ -n "\${!name:-}" ] || grep -q "^$name=" .env; then return 0; fi`,
      `  can_ask || return 0`,
      `  if [ "$secret" = 1 ]; then read -rsp "$name ($what, input hidden, Enter to skip): " v </dev/tty; echo; else read -rp "$name ($what, Enter to skip): " v </dev/tty; fi`,
      `  [ -n "$v" ] && printf '%s=%s\\n' "$name" "$v" >> .env || true`,
      `}`,
      ...envVars.map(([n, comp]) => `ask ${n} ${shq(`used by ${comp}`)} ${SECRET.test(n) ? 1 : 0}`),
    );
  }
  out.push("");
  return out;
}

/**
 * Write SETUP_TODO.md listing tokens still in the YAML and env vars still unset, and print a loud box pointing
 * at it. Always exits the block with status 0. `envWhere` says where env vars must be set ("local" or "dagster-plus").
 * Sets TODO_LEFT=1 when anything is left, so a later step can mention it.
 */
export function todoLines(tokens: AskToken[], envVars: [string, string][], defsDir: string, envWhere: "local" | "dagster-plus"): string[] {
  if (!tokens.length && !envVars.length) return ["TODO_LEFT=0"];
  const where =
    envWhere === "dagster-plus"
      ? "in Dagster+ under Deployment > Environment variables (and in .env to run locally)"
      : "in .env (locally) and, once deployed, in Dagster+ under Deployment > Environment variables";
  const out: string[] = [
    "# What's still needed goes in SETUP_TODO.md (nothing here fails the script).",
    "TODO_LEFT=0",
    `TODO_FILE="$PWD/SETUP_TODO.md"`,
    `{`,
    `  echo "# Before this project can run"`,
    `  echo`,
    `  echo "Generated by the setup script. Delete this file once everything below is done."`,
  ];
  if (tokens.length) {
    out.push(
      `  T=""`,
      ...tokens.map(
        (t) =>
          `  for hit in $(grep -rn ${shq(t.token)} ${defsDir} 2>/dev/null | cut -d: -f1,2); do T="$T- \\\`${t.token}\\\`: ${t.what.replace(/["`$\\]/g, "")} (in $hit)\\n"; done`,
      ),
      `  if [ -n "$T" ]; then echo; echo "## Values to fill in"; echo; echo "Replace each token in the file named with the real value."; echo; printf "%b" "$T"; fi`,
    );
  }
  if (envVars.length) {
    out.push(
      `  E=""`,
      ...envVars.map(
        ([n, comp]) =>
          `  if [ -z "\${${n}:-}" ] && ! grep -q "^${n}=" .env 2>/dev/null; then E="$E- \\\`${n}\\\` (used by ${comp.replace(/["`$\\]/g, "")})\\n"; fi`,
      ),
      `  if [ -n "$E" ]; then echo; echo "## Env vars to set"; echo; echo "Set each one ${where}."; echo; printf "%b" "$E"; fi`,
    );
  }
  out.push(
    `} > "$TODO_FILE"`,
    `if grep -q "^## " "$TODO_FILE"; then`,
    `  TODO_LEFT=1`,
    `  echo`,
    `  echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"`,
    `  echo "!!  NOT READY TO RUN YET: some values are still needed."`,
    `  echo "!!  The list, with what each one is and where it goes: $TODO_FILE"`,
    `  echo "!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!!"`,
    `  sed -n '/^## /,$p' "$TODO_FILE" | sed 's/^/   /'`,
    `else`,
    `  rm -f "$TODO_FILE"`,
    `fi`,
    "",
  );
  return out;
}

/**
 * For a deploy: when SETUP_TODO.md still has items (run after todoLines), deploy every schedule and sensor the
 * YAML starts as RUNNING as STOPPED instead, so a first deploy doesn't launch runs that fail for want of those
 * values. Adds turning them back on as the last item in SETUP_TODO.md. Does nothing when nothing is missing.
 */
export function stopUntilReadyLines(defsDir: string): string[] {
  return [
    "# Something is still missing, so schedules and sensors deploy STOPPED (their runs would fail until it's set).",
    'if [ "$TODO_LEFT" = 1 ]; then',
    "  S=\"\"",
    `  for f in $(grep -rlE "default_status:[[:space:]]*[\\"']?RUNNING" ${defsDir} 2>/dev/null); do`,
    `    sed -i.bak -E "s/(default_status:[[:space:]]*)[\\"']?RUNNING[\\"']?/\\1STOPPED/" "$f" && rm -f "$f.bak"`,
    '    S="$S- \\`$(basename "$(dirname "$f")")\\` ($f)\\n"',
    "  done",
    '  if [ -n "$S" ]; then',
    "    {",
    "      echo",
    '      echo "## Then turn these on"',
    "      echo",
    '      echo "They were deployed STOPPED because the values above were missing. Once those are set, turn each one on in"',
    "      echo \"Dagster+ (Automation, then the toggle next to its name), or set default_status: RUNNING in its file and redeploy.\"",
    "      echo",
    '      printf "%b" "$S"',
    '    } >> "$TODO_FILE"',
    '    echo "Schedules and sensors deploy STOPPED until SETUP_TODO.md is done:"',
    '    printf "%b" "$S" | sed "s/^/   /"',
    "  fi",
    "fi",
    "",
  ];
}
