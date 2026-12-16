/** Share links and Markdown export for DCC Agent conversations (see api/dcc-share.ts). */

/** The parts of a chat exchange this module reads; the widget's ThreadItem has all of them. */
export type ShareableItem = {
  question: string;
  newSession?: boolean;
  answer: {
    summary?: string;
    recommendations?: {
      component_name: string;
      why: string;
      category?: string;
      install_command?: string;
      defs_snippet?: string;
    }[];
    walkthroughs?: { title: string; why: string; url: string }[];
    assumptions?: string[];
    clarifying_questions?: { question: string; why?: string; options?: string[]; default?: string }[];
    shell_script?: string;
    accounts_needed?: { service: string; why?: string; env_var?: string }[];
    conversation?: unknown[];
    [key: string]: unknown;
  };
};

export type ShareInfo = { id: string; url: string; delete_token: string };

const SHARES_KEY = "dcc-agent-shares-v1";

/** Only the last exchange's `conversation` is ever resent to the agent, so the snapshot keeps that
 *  one (so "Continue this chat" still has the agent's memory) and drops the rest, which is most
 *  of a long chat's size. */
export function snapshotForShare<T extends ShareableItem>(thread: T[]): T[] {
  return thread.map((item, i) =>
    i === thread.length - 1
      ? { ...item, answer: { ...item.answer, conversation: stripStaticCatalog(item.answer.conversation) } }
      : { ...item, answer: { ...item.answer, conversation: undefined } },
  );
}

/** Must match STATIC_CATALOG_MARKER in api/dcc-agent.ts, which rebuilds the block when a shared chat is continued. */
export const STATIC_CATALOG_MARKER = "[[DCC_STATIC_CATALOG]]";

/** The first message's first block is the full registry catalog (several hundred KB, the same for every chat).
 *  Replace it with a marker so a shared chat fits the share size limit. */
function stripStaticCatalog(conversation: unknown[] | undefined): unknown[] | undefined {
  if (!Array.isArray(conversation) || conversation.length === 0) return conversation;
  const first = conversation[0] as { role?: string; content?: unknown };
  if (first?.role !== "user" || !Array.isArray(first.content) || first.content.length === 0) return conversation;
  const b0 = first.content[0] as { type?: string; text?: string };
  if (b0?.type !== "text" || typeof b0.text !== "string" || !b0.text.startsWith("Candidate DCC registry catalog")) {
    return conversation;
  }
  return [{ ...first, content: [{ ...b0, text: STATIC_CATALOG_MARKER }, ...first.content.slice(1)] }, ...conversation.slice(1)];
}

export async function createShare<T extends ShareableItem>(thread: T[]): Promise<ShareInfo> {
  const title = thread[0]?.question?.slice(0, 200);
  const r = await fetch("/api/dcc-share", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ thread: snapshotForShare(thread), title }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.error || `Sharing failed (HTTP ${r.status})`);
  rememberShare(data as ShareInfo);
  return data as ShareInfo;
}

export async function deleteShare(share: ShareInfo): Promise<void> {
  const r = await fetch(
    `/api/dcc-share?id=${encodeURIComponent(share.id)}&token=${encodeURIComponent(share.delete_token)}`,
    { method: "DELETE" },
  );
  if (!r.ok && r.status !== 404) {
    const data = await r.json().catch(() => ({}));
    throw new Error(data?.error || `Couldn't stop sharing (HTTP ${r.status})`);
  }
  forgetShare(share.id);
}

export async function fetchShare<T>(id: string): Promise<{ title: string | null; created_at: string; thread: T[] }> {
  const r = await fetch(`/api/dcc-share?id=${encodeURIComponent(id)}`);
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(data?.error || `Couldn't load this conversation (HTTP ${r.status})`);
  return data;
}

/** Shares this browser created, newest first, so it can stop sharing them later. */
export function myShares(): ShareInfo[] {
  try {
    const v = JSON.parse(window.localStorage.getItem(SHARES_KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

function rememberShare(s: ShareInfo) {
  try {
    window.localStorage.setItem(SHARES_KEY, JSON.stringify([s, ...myShares().filter((x) => x.id !== s.id)].slice(0, 100)));
  } catch {
    /* storage unavailable: the link still works, it just can't be revoked from this browser */
  }
}

function forgetShare(id: string) {
  try {
    window.localStorage.setItem(SHARES_KEY, JSON.stringify(myShares().filter((x) => x.id !== id)));
  } catch {
    /* ignore */
  }
}

const fence = (code: string, lang = "") => {
  const ticks = code.includes("```") ? "````" : "```";
  return `${ticks}${lang}\n${code.replace(/\n+$/, "")}\n${ticks}`;
};

/** The conversation as Markdown, for pasting into Slack, a doc or a ticket. */
export function threadToMarkdown(thread: ShareableItem[], heading = "DCC Agent conversation"): string {
  const out: string[] = [`# ${heading}`];
  for (const { question, answer, newSession } of thread) {
    if (newSession) out.push("---\n*New conversation*");
    out.push(`## You\n\n${question.trim()}`);
    const a: string[] = [];
    if (answer.summary) a.push(answer.summary.trim());
    if (answer.clarifying_questions?.length) {
      a.push(
        "**Questions before I go on:**\n\n" +
          answer.clarifying_questions
            .map((q, i) => {
              const opts = q.options?.length ? `\n   Options: ${q.options.join(" · ")}` : "";
              return `${i + 1}. ${q.question}${q.why ? ` *(${q.why})*` : ""}${opts}`;
            })
            .join("\n"),
      );
    }
    for (const r of answer.recommendations ?? []) {
      const parts = [`### ${r.component_name}${r.category ? ` (${r.category})` : ""}`, r.why];
      if (r.install_command) parts.push(fence(r.install_command, "bash"));
      if (r.defs_snippet) parts.push(fence(r.defs_snippet, "yaml"));
      a.push(parts.join("\n\n"));
    }
    if (answer.walkthroughs?.length) {
      a.push("**Walkthroughs:**\n\n" + answer.walkthroughs.map((w) => `- [${w.title}](${w.url}): ${w.why}`).join("\n"));
    }
    if (answer.accounts_needed?.length) {
      a.push(
        "**Accounts needed:**\n\n" +
          answer.accounts_needed
            .map((x) => `- ${x.service}${x.env_var ? ` (\`${x.env_var}\`)` : ""}${x.why ? `: ${x.why}` : ""}`)
            .join("\n"),
      );
    }
    if (answer.assumptions?.length) a.push("**Assumptions:**\n\n" + answer.assumptions.map((x) => `- ${x}`).join("\n"));
    if (answer.shell_script) a.push("**Scaffold script:**\n\n" + fence(answer.shell_script, "bash"));
    out.push(`## DCC Agent\n\n${a.join("\n\n") || "_(no answer)_"}`);
  }
  return out.join("\n\n") + "\n";
}
