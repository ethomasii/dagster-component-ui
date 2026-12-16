import { useEffect, useRef, useState } from "react";
import { OPEN_DCC_WIDGET_EVENT, type OpenDccWidgetDetail } from "../lib/openDccWidget";
import { loadStoredThread, saveStoredThread } from "../lib/dccAgentThreadStore";
import { loadDashboardAssets, loadTemplate, needsDashboardAssets, previewIsLocal, previewTemplateUrl, renderPreview, type DashboardPreview } from "../lib/dashboardPreview";
import { setupSteps, signupLink, type AccountNeeded } from "../lib/signupLinks";
import { buildDeployScript, buildScaffoldScript } from "../lib/scaffoldScript";
import { createShare, deleteShare, threadToMarkdown, type ShareInfo } from "../lib/dccAgentShare";
import {
  Sparkles,
  X,
  Send,
  Loader2,
  Copy,
  Check,
  AlertCircle,
  Maximize2,
  Minimize2,
  ExternalLink,
  Link2,
  FileText,
} from "lucide-react";

/**
 * Floating DCC Agent widget mounted in Layout — a chat-style popup in
 * the bottom-right corner, available on every page. Shares its chat
 * engine (useDccAgentChat) and chat UI (DccAgentChatPanel) with the
 * standalone `/dcc-agent` page (src/pages/DccAgentStandalonePage.tsx) —
 * the "pop out" button hands a snapshot of the conversation to that page
 * across the real browser-window boundary via localStorage.
 *
 *   closed → FAB (sparkles button) in bottom-right
 *   open   → fixed-position panel ~400×600
 *   expanded → same panel scaled up ~700×80vh
 *
 * Submits intent to /api/dcc-agent (see api/dcc-agent.ts) and renders
 * the ranked recommendations + install commands + defs.yaml snippets,
 * optionally with a full project-scaffold shell script.
 */

type Recommendation = {
  component_name: string;
  component_id?: string;
  why: string;
  category: string;
  install_command: string;
  defs_snippet: string;
};

type Walkthrough = {
  slug: string;
  title: string;
  why: string;
  url: string;
};

type ClarifyingQuestion = {
  question: string;
  why: string;
  options?: string[];
  default?: string;
};

type AgentResponse = {
  summary?: string;
  recommendations?: Recommendation[];
  walkthroughs?: Walkthrough[];
  assumptions: string[];
  /** Set when the agent needs answers before it writes final YAML. The
   *  widget then shows only the questions and the planned component names;
   *  the plan, YAML and assumptions come with the next answer. */
  clarifying_questions?: ClarifyingQuestion[];
  shell_script?: string;
  /** Sample-content preview of an html_dashboard page, rendered with the real template. */
  preview?: DashboardPreview;
  /** Accounts / API keys the pipeline needs, shown with sign-up links. */
  accounts_needed?: AccountNeeded[];
  /** Opaque — the client never reads this, just stores it and resends it
   *  verbatim on the next question so the agent remembers this exchange. */
  conversation?: unknown[];
  meta?: {
    model: string;
    input_tokens: number;
    output_tokens: number;
    cache_read_tokens?: number;
    cache_write_tokens?: number;
    manifest_total: number;
    playbooks_matched?: string[];
    fetches_reused?: number;
    schemas_fetched?: number;
    claude_calls?: number;
    answer_tokens_est?: number;
    elapsed_ms?: number;
    readmes_fetched?: number;
    walkthroughs_fetched?: number;
    readme_searches?: number;
    skill_refs_fetched?: number;
  };
};

const STARTER_PROMPTS = [
  // Q&A intents (agent answers with summary + optional walkthrough / docs link)
  "Do you have an example of pgvector RAG?",
  "How does incremental loading work in dlt ingestion?",
  "What Salesforce components are available and when should I use them vs dagster-salesforce?",
  // Build intents (agent recommends components + generates defs.yaml)
  "Sync Salesforce contacts into BigQuery every 6 hours with schema validation",
  "Ingest CSV drops from S3 into DuckDB, deduped by primary key",
  "Score customer churn nightly with XGBoost, write predictions to Postgres",
];

export type ThreadItem = {
  question: string;
  answer: AgentResponse;
  /** True when this exchange intentionally did NOT inherit the
   *  conversation above it (e.g. a fresh ask from the homepage box while
   *  the widget still had an unrelated chat open) — renders a divider so
   *  it's clear the agent wasn't using that older context, even though
   *  it's still visible above. */
  newSession?: boolean;
};

/** Shared chat engine for both the floating widget and the standalone
 *  `/dcc-agent` page. Each mount gets its own independent instance —
 *  hydrated from whatever the OTHER side last saved to localStorage (if
 *  it has nothing of its own yet) and persisted back on every change, so
 *  "pop out" carries the conversation across the window boundary without
 *  the two ever needing a live connection to each other. */
export function useDccAgentChat() {
  const [intent, setIntent] = useState("");
  const [includeShell, setIncludeShell] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [thread, setThread] = useState<ThreadItem[]>(() => loadStoredThread<ThreadItem>());
  const [progress, setProgress] = useState<string[]>([]);
  // The answer as it's being written: the summary and each finished recommendation, shown under the
  // spinner until the full answer arrives.
  const [partial, setPartial] = useState<{ summary: string; recommendations: Recommendation[]; writing: number } | null>(null);

  useEffect(() => {
    saveStoredThread(thread);
  }, [thread]);

  /** Core request/stream plumbing, shared by a typed-in question, a
   *  context-free ask, and a retroactive "generate the scaffold for
   *  that" follow-up click. */
  async function sendMessage(
    q: string,
    priorConversation: unknown[] | undefined,
    includeShellOverride: boolean,
    opts: { newSession?: boolean } = {},
  ) {
    setLoading(true);
    setError(null);
    setProgress([]);
    setPartial(null);
    try {
      const r = await fetch("/api/dcc-agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          intent: q,
          options: { include_shell_script: includeShellOverride },
          ...(priorConversation ? { conversation: priorConversation } : {}),
        }),
      });
      if (!r.ok || !r.body) {
        // Non-SSE error (very early failure)
        const t = await r.text();
        throw new Error(t || `HTTP ${r.status}`);
      }
      // Consume SSE stream: frames are `data: {json}\n\n`.
      const reader = r.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const frames = buf.split("\n\n");
        buf = frames.pop() ?? "";
        for (const frame of frames) {
          const line = frame.trim();
          if (!line.startsWith("data:")) continue;
          const jsonStr = line.slice(5).trim();
          let evt: { type?: string; message?: string } & Record<string, unknown>;
          try {
            evt = JSON.parse(jsonStr);
          } catch {
            continue;
          }
          if (evt.type === "progress" && typeof evt.message === "string") {
            const msg = evt.message;
            setProgress((prev) => [...prev, msg]);
          } else if (evt.type === "partial") {
            setPartial({
              summary: typeof evt.summary === "string" ? evt.summary : "",
              recommendations: Array.isArray(evt.recommendations) ? (evt.recommendations as Recommendation[]) : [],
              writing: typeof evt.writing === "number" ? evt.writing : 0,
            });
          } else if (evt.type === "answer") {
            setPartial(null);
            const ans = evt as unknown as AgentResponse;
            setThread((prev) => [...prev, { question: q, answer: ans, newSession: opts.newSession }]);
            setIntent("");
          } else if (evt.type === "error" && typeof evt.message === "string") {
            setError(evt.message);
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
      setPartial(null);
    }
  }

  function submit(text?: string) {
    const q = (text ?? intent).trim();
    if (!q || loading) return undefined;
    // Follow-up support: resend the prior conversation (opaque to this
    // widget — it just stores and replays what the server last returned)
    // so a question like "how do I schedule these" has context instead of
    // being answered cold every time.
    const priorConversation = thread.length > 0 ? thread[thread.length - 1].answer.conversation : undefined;
    return sendMessage(q, priorConversation, includeShell);
  }

  /** Always starts a fresh context, ignoring whatever the widget already
   *  had open — for entry points where carrying over unrelated prior
   *  context would be wrong, e.g. the homepage's "Not sure where to
   *  start?" box firing off its own independent ask. The older exchange
   *  stays visible above it in the thread; it's just not sent to the
   *  model anymore. */
  function submitFresh(text: string) {
    const q = text.trim();
    if (!q || loading) return undefined;
    return sendMessage(q, undefined, includeShell, { newSession: thread.length > 0 });
  }

  function reset() {
    setIntent("");
    setThread([]);
    setError(null);
    setProgress([]);
  }

  return {
    intent,
    setIntent,
    includeShell,
    setIncludeShell,
    loading,
    error,
    thread,
    progress,
    partial,
    submit,
    submitFresh,
    reset,
  };
}

type DccAgentChat = ReturnType<typeof useDccAgentChat>;

/** The thread + starter-prompts + loading/error states + footer input —
 *  everything below the header. Identical markup works inside the
 *  floating panel's fixed-size container and the standalone page's
 *  full-height one; only the surrounding chrome differs between them. */
export function DccAgentChatPanel({ chat }: { chat: DccAgentChat }) {
  // "Ask" starts a conversation; afterwards the button matches what the user is doing.
  const lastAnswer = chat.thread[chat.thread.length - 1]?.answer;
  const submitLabel =
    chat.thread.length === 0
      ? "Ask"
      : (lastAnswer?.clarifying_questions?.length ?? 0) > 0
        ? "Send answers"
        : "Send";
  const bodyRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  /** Height the user dragged the message box to; auto-grow never shrinks below it. */
  const manualHeight = useRef<number | null>(null);
  const autoHeight = useRef<number | null>(null);

  // Grow the message box with its text (long clarifying-question answers),
  // up to half the panel; past that it scrolls. Empty box -> back to normal.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    if (!chat.intent) manualHeight.current = null;
    const panel = bodyRef.current?.parentElement?.clientHeight ?? window.innerHeight;
    const cap = Math.max(120, Math.round(Math.min(panel, window.innerHeight) * 0.5));
    el.style.height = "auto";
    const fit = Math.min(el.scrollHeight + 2, cap);
    const height = Math.max(fit, manualHeight.current ?? 0);
    el.style.height = `${height}px`;
    autoHeight.current = height;
  }, [chat.intent]);

  const putDraftInInput = (text: string) => {
    chat.setIntent(text);
    requestAnimationFrame(() => {
      const el = inputRef.current;
      if (!el) return;
      el.focus();
      el.setSelectionRange(el.value.length, el.value.length);
    });
  };

  useEffect(() => {
    bodyRef.current?.scrollTo({ top: bodyRef.current.scrollHeight, behavior: "smooth" });
  }, [chat.thread.length, chat.loading]);

  // Follow streamed recommendations as they arrive, unless the user scrolled up to read something.
  const lastSeenHeight = useRef(0);
  useEffect(() => {
    const el = bodyRef.current;
    if (!el || !chat.partial) return;
    const wasAtBottom = el.scrollTop + el.clientHeight >= lastSeenHeight.current - 80;
    if (wasAtBottom) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    lastSeenHeight.current = el.scrollHeight;
  }, [chat.partial?.recommendations.length, chat.partial?.summary]);

  return (
    <>
      {/* Body */}
      <div
        ref={bodyRef}
        style={{
          flex: 1,
          overflowY: "auto",
          padding: "14px 14px 8px",
          display: "flex",
          flexDirection: "column",
          gap: 12,
        }}
      >
        {chat.thread.length === 0 && !chat.loading && !chat.error && (
          <>
            <p style={{ margin: 0, fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55 }}>
              Ask a question <em>or</em> describe what you want to build. The agent can:
            </p>
            <ul style={{ margin: "4px 0 0 18px", padding: 0, fontSize: 12.5, color: "var(--text-muted)", lineHeight: 1.6 }}>
              <li>Answer how-does-X-work questions (dips into READMEs + schemas)</li>
              <li>Point at live-validated walkthroughs when you want an example</li>
              <li>Recommend components + generate <code>defs.yaml</code> for a pipeline</li>
              <li>Fall back to the official <code>dagster-&lt;vendor&gt;</code> package when no registry component fits</li>
              <li>Produce a full project-scaffold shell script (opt-in below)</li>
            </ul>
            <div>
              <div style={{ fontSize: 11, color: "var(--text-muted)", marginBottom: 6, fontWeight: 600 }}>
                Try one:
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {STARTER_PROMPTS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => {
                      chat.setIntent(p);
                      void chat.submit(p);
                    }}
                    style={starterChipStyle}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </>
        )}

        {chat.thread.map((item, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {item.newSession && <NewSessionDivider />}
            <AnswerBlock
              item={item}
              scaffoldDisabled={chat.loading}
              onDraftReply={i === chat.thread.length - 1 ? putDraftInInput : undefined}
              currentDraft={chat.intent}
            />
          </div>
        ))}

        {chat.loading && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text)", fontSize: 13, fontWeight: 500 }}>
              <Loader2 size={14} className="spin" aria-hidden />
              <span>
                {chat.partial && chat.partial.writing > 0
                  ? `Writing component ${Math.min(chat.partial.writing, chat.partial.recommendations.length + 1)} of ${chat.partial.writing}+`
                  : chat.progress.length > 0 ? chat.progress[chat.progress.length - 1] : "Thinking"}
                <span className="dcc-dots"><span>.</span><span>.</span><span>.</span></span>
              </span>
            </div>
            {chat.progress.length > 1 && (
              <ul
                style={{
                  margin: "4px 0 0 22px",
                  padding: 0,
                  fontSize: 11,
                  color: "var(--text-muted)",
                  lineHeight: 1.5,
                  listStyle: "none",
                }}
              >
                {chat.progress.slice(0, -1).slice(-6).map((line, i) => (
                  <li key={`${line}-${i}`} className="dcc-fade-in" style={{ marginTop: 2 }}>
                    <span style={{ color: "var(--text-dim, var(--text-muted))" }}>✓ </span>
                    {line}
                  </li>
                ))}
              </ul>
            )}
            {chat.partial && (chat.partial.summary || chat.partial.recommendations.length > 0) && (
              <div className="dcc-fade-in" style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 8 }}>
                {chat.partial.summary && <p style={{ margin: 0, fontSize: 13, lineHeight: 1.5 }}>{chat.partial.summary}</p>}
                {chat.partial.recommendations.map((r) => (
                  <RecommendationCard key={r.component_name} rec={r} />
                ))}
              </div>
            )}
          </div>
        )}

        {chat.error && (
          <div className="callout-help" style={{ borderLeftColor: "var(--error)" }}>
            <p style={{ margin: 0, fontWeight: 600, display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
              <AlertCircle size={14} aria-hidden /> Agent error
            </p>
            <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--text-muted)" }}>{chat.error}</p>
          </div>
        )}
      </div>

      {chat.thread.length > 0 && !chat.loading && <ChatShareBar thread={chat.thread} />}

      {/* Footer input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void chat.submit();
        }}
        style={{
          borderTop: "1px solid var(--border)",
          padding: 10,
          display: "flex",
          flexDirection: "column",
          gap: 8,
        }}
      >
        <textarea
          ref={inputRef}
          onMouseUp={(e) => {
            // The user dragged the resize handle: remember that height.
            const h = e.currentTarget.offsetHeight;
            if (autoHeight.current !== null && Math.abs(h - autoHeight.current) > 2) {
              manualHeight.current = h;
              autoHeight.current = h;
            }
          }}
          value={chat.intent}
          onChange={(e) => chat.setIntent(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
              e.preventDefault();
              void chat.submit();
            }
          }}
          placeholder={chat.thread.length > 0 ? "Ask a follow-up…" : "e.g. Sync Salesforce contacts into BigQuery every 6 hours"}
          rows={2}
          maxLength={2000}
          disabled={chat.loading}
          style={{
            width: "100%",
            padding: "8px 10px",
            fontSize: 13,
            fontFamily: "inherit",
            lineHeight: 1.5,
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "var(--bg-elevated)",
            color: "var(--text)",
            resize: "vertical",
            minHeight: 56,
            overflowY: "auto",
            boxSizing: "border-box",
          }}
        />
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <label
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              fontSize: 11,
              color: "var(--text-muted)",
              cursor: "pointer",
              flex: 1,
            }}
          >
            <input
              type="checkbox"
              checked={chat.includeShell}
              onChange={(e) => chat.setIncludeShell(e.target.checked)}
              disabled={chat.loading}
            />
            Include scaffold script
          </label>
          <button
            type="submit"
            disabled={!chat.intent.trim() || chat.loading}
            style={{
              padding: "7px 12px",
              fontSize: 12,
              fontWeight: 600,
              borderRadius: 8,
              border: "none",
              cursor: chat.intent.trim() && !chat.loading ? "pointer" : "not-allowed",
              background:
                chat.intent.trim() && !chat.loading
                  ? "linear-gradient(135deg, var(--accent) 0%, #5b21b6 100%)"
                  : "var(--bg-elevated)",
              color: chat.intent.trim() && !chat.loading ? "#fff" : "var(--text-muted)",
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            {chat.loading ? (
              <Loader2 size={12} className="spin" aria-hidden />
            ) : (
              <Send size={12} aria-hidden />
            )}
            {submitLabel}
          </button>
        </div>
      </form>
    </>
  );
}

/** "Copy as Markdown" and "Share link" for the conversation so far. A share is a frozen snapshot:
 *  messages sent after it don't reach the link (sharing again makes a new one). */
function ChatShareBar({ thread }: { thread: ThreadItem[] }) {
  const [share, setShare] = useState<{ info: ShareInfo; length: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ text: string; error?: boolean } | null>(null);
  const flash = (text: string, error = false) => {
    setNote({ text, error });
    if (!error) window.setTimeout(() => setNote((n) => (n?.text === text ? null : n)), 2500);
  };
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      flash(done);
    } catch {
      flash("Couldn't reach the clipboard; select and copy the link below.", true);
    }
  };
  const doShare = async () => {
    setBusy(true);
    setNote(null);
    try {
      const info = await createShare(thread);
      setShare({ info, length: thread.length });
      await copy(info.url, "Link copied. Anyone with it can read this conversation.");
    } catch (e: any) {
      flash(e?.message || String(e), true);
    } finally {
      setBusy(false);
    }
  };
  const stopSharing = async () => {
    if (!share) return;
    setBusy(true);
    try {
      await deleteShare(share.info);
      setShare(null);
      flash("Stopped sharing. The link no longer works.");
    } catch (e: any) {
      flash(e?.message || String(e), true);
    } finally {
      setBusy(false);
    }
  };
  const stale = share && share.length !== thread.length;
  return (
    <div style={{ borderTop: "1px solid var(--border)", padding: "6px 10px", display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={shareButtonStyle} onClick={() => void copy(threadToMarkdown(thread), "Conversation copied as Markdown.")}>
          <FileText size={12} aria-hidden /> Copy as Markdown
        </button>
        <button type="button" style={shareButtonStyle} disabled={busy} onClick={() => void doShare()}>
          {busy ? <Loader2 size={12} className="spin" aria-hidden /> : <Link2 size={12} aria-hidden />}
          {share ? (stale ? "Share updated link" : "Share again") : "Share link"}
        </button>
        {note && (
          <span style={{ fontSize: 11, color: note.error ? "var(--error)" : "var(--text-muted)" }}>{note.text}</span>
        )}
      </div>
      {share && (
        <div style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11, color: "var(--text-muted)" }}>
          <input
            readOnly
            value={share.info.url}
            onFocus={(e) => e.currentTarget.select()}
            aria-label="Share link"
            style={{
              flex: 1,
              minWidth: 0,
              fontSize: 11,
              padding: "4px 6px",
              borderRadius: 6,
              border: "1px solid var(--border)",
              background: "var(--bg-elevated)",
              color: "var(--text)",
            }}
          />
          <button type="button" style={shareButtonStyle} onClick={() => void copy(share.info.url, "Link copied.")}>
            <Copy size={12} aria-hidden /> Copy
          </button>
          <button type="button" style={shareButtonStyle} disabled={busy} onClick={() => void stopSharing()}>
            <X size={12} aria-hidden /> Stop sharing
          </button>
        </div>
      )}
      {stale && (
        <span style={{ fontSize: 11, color: "var(--text-muted)" }}>
          The link shows the conversation as it was when you shared it. Share again to include newer messages.
        </span>
      )}
    </div>
  );
}

/** A conversation shown read-only (the shared-link page): same rendering as the chat, no input. */
export function DccAgentReadOnlyThread({ thread }: { thread: ThreadItem[] }) {
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {thread.map((item, i) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {item.newSession && <NewSessionDivider />}
          <AnswerBlock item={item} scaffoldDisabled={false} />
        </div>
      ))}
    </div>
  );
}

function NewSessionDivider() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "2px 0" }}>
      <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
      <span
        style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: 0.4,
          textTransform: "uppercase",
          color: "var(--text-muted)",
          whiteSpace: "nowrap",
        }}
      >
        New conversation
      </span>
      <div style={{ flex: 1, height: 1, background: "var(--border)" }} />
    </div>
  );
}

export function DccAgentWidget() {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const chat = useDccAgentChat();

  // Lets the homepage hero (or anywhere else) open this widget programmatically, optionally
  // with a prefilled intent that gets auto-submitted immediately. Always treated as a fresh
  // ask (submitFresh) — the widget may already have an unrelated conversation open that the
  // user never explicitly cleared, and this entry point shouldn't silently feed that into a
  // new, unrelated question.
  useEffect(() => {
    const onOpen = (e: Event) => {
      const detail = (e as CustomEvent<OpenDccWidgetDetail>).detail;
      setOpen(true);
      setExpanded(true);
      if (detail?.intent) {
        chat.setIntent(detail.intent);
        void chat.submitFresh(detail.intent);
      }
    };
    window.addEventListener(OPEN_DCC_WIDGET_EVENT, onOpen);
    return () => window.removeEventListener(OPEN_DCC_WIDGET_EVENT, onOpen);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function popOut() {
    saveStoredThread(chat.thread);
    window.open("/dcc-agent", "_blank", "noopener,noreferrer");
  }

  // ── Closed: FAB ──────────────────────────────────────────────────
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Ask the DCC Agent"
        aria-label="Ask the DCC Agent"
        style={{
          position: "fixed",
          bottom: 24,
          right: 24,
          zIndex: 50,
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "12px 18px",
          fontSize: 14,
          fontWeight: 600,
          borderRadius: 999,
          border: "none",
          background: "linear-gradient(135deg, var(--accent) 0%, #5b21b6 100%)",
          color: "#fff",
          cursor: "pointer",
          boxShadow: "0 10px 25px rgba(0,0,0,0.35), 0 0 0 1px rgba(255,255,255,0.08)",
        }}
      >
        <Sparkles size={16} aria-hidden />
        <span>Ask DCC</span>
      </button>
    );
  }

  // The remainder renders the open panel.

  // ── Open: floating panel ─────────────────────────────────────────
  const panelWidth = expanded ? "min(700px, 92vw)" : "min(420px, 92vw)";
  const panelHeight = expanded ? "min(80vh, 720px)" : "min(620px, 80vh)";

  return (
    <div
      role="dialog"
      aria-label="DCC Agent"
      style={{
        position: "fixed",
        bottom: 24,
        right: 24,
        zIndex: 50,
        width: panelWidth,
        height: panelHeight,
        display: "flex",
        flexDirection: "column",
        borderRadius: 16,
        border: "1px solid var(--border-strong)",
        background: "var(--bg-card)",
        boxShadow: "0 20px 50px rgba(0,0,0,0.35)",
        overflow: "hidden",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          padding: "12px 14px",
          borderBottom: "1px solid var(--border)",
          background: "linear-gradient(180deg, rgba(6, 182, 212, 0.06), transparent)",
        }}
      >
        <Sparkles size={16} color="var(--cyan)" aria-hidden />
        <div style={{ flex: 1, fontWeight: 700, fontSize: 14 }}>DCC Agent</div>
        {chat.thread.length > 0 && (
          <button
            type="button"
            onClick={chat.reset}
            title="New question"
            style={iconBtnStyle}
          >
            <span style={{ fontSize: 11 }}>New</span>
          </button>
        )}
        <button
          type="button"
          onClick={popOut}
          title="Open in its own window"
          style={iconBtnStyle}
        >
          <ExternalLink size={13} aria-hidden />
        </button>
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          title={expanded ? "Collapse" : "Expand"}
          style={iconBtnStyle}
        >
          {expanded ? <Minimize2 size={13} aria-hidden /> : <Maximize2 size={13} aria-hidden />}
        </button>
        <button
          type="button"
          onClick={() => setOpen(false)}
          title="Close"
          style={iconBtnStyle}
        >
          <X size={14} aria-hidden />
        </button>
      </div>

      <DccAgentChatPanel chat={chat} />
    </div>
  );
}

/** One Q&A exchange in the thread, rendered as a chat-style pair: the
 *  user's own question as a right-aligned bubble, then the agent's reply
 *  below it (summary/recommendations/etc., same content as before — just
 *  grouped so it visibly reads as a reply to that bubble, not a fresh
 *  standalone report). */
/** Numbered reply skeleton for the agent's clarifying questions: one line
 *  per question, prefilled with any answer already picked. */
function clarifyTemplate(questions: ClarifyingQuestion[], picked: Record<number, string> = {}): string {
  return questions.map((q, i) => `${i + 1}. ${q.question} → ${picked[i] ?? ""}`).join("\n");
}

/** Reads the answers back out of a draft built by clarifyTemplate, so
 *  clicking a second option keeps what was already typed for the others. */
function parseClarifyDraft(draft: string, questions: ClarifyingQuestion[]): Record<number, string> {
  const out: Record<number, string> = {};
  for (const line of draft.split("\n")) {
    const m = line.match(/^(\d+)\.\s.*?→\s?(.*)$/);
    if (m) {
      const idx = Number(m[1]) - 1;
      if (idx >= 0 && idx < questions.length && m[2].trim()) out[idx] = m[2].trim();
    }
  }
  return out;
}

function AnswerBlock({
  item,
  scaffoldDisabled,
  onDraftReply,
  currentDraft,
}: {
  item: ThreadItem;
  scaffoldDisabled: boolean;
  /** Only passed for the latest exchange: fills the input box with a reply. */
  onDraftReply?: (text: string) => void;
  currentDraft?: string;
}) {
  const { question, answer } = item;
  const questions = answer.clarifying_questions ?? [];
  const clarifying = questions.length > 0;
  const canOfferScaffold = !clarifying && !answer.shell_script && (answer.recommendations?.length ?? 0) > 0;
  /** Built locally from this answer's own install commands + defs snippets: no second agent call. */
  const [localScript, setLocalScript] = useState<string | null>(null);
  const [deployScript, setDeployScript] = useState<string | null>(null);
  const pickOption = (qi: number, option: string) => {
    if (!onDraftReply) return;
    const picked = parseClarifyDraft(currentDraft ?? "", questions);
    picked[qi] = option;
    onDraftReply(clarifyTemplate(questions, picked));
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <p
          style={{
            margin: 0,
            maxWidth: "85%",
            padding: "8px 12px",
            fontSize: 12.5,
            lineHeight: 1.5,
            color: "#fff",
            background: "linear-gradient(135deg, var(--accent) 0%, #5b21b6 100%)",
            borderRadius: "14px 14px 4px 14px",
            whiteSpace: "pre-wrap",
            wordBreak: "break-word",
          }}
        >
          {question}
        </p>
      </div>
      <div
        className="dcc-fade-in"
        style={{
          display: "flex",
          flexDirection: "column",
          gap: 12,
          maxWidth: "92%",
          padding: "10px 12px",
          background: "var(--bg-elevated)",
          border: "1px solid var(--border)",
          borderRadius: "4px 14px 14px 14px",
        }}
      >
      {answer.summary && (
        <section className="dcc-fade-in">
          <p
            style={{
              margin: 0,
              fontSize: 13,
              lineHeight: 1.6,
              color: "var(--text)",
            }}
          >
            {answer.summary}
          </p>
        </section>
      )}

      {clarifying && (answer.recommendations?.length ?? 0) > 0 && (
        <p style={{ margin: 0, fontSize: 11.5, color: "var(--text-muted)" }}>
          Planning to use:{" "}
          {answer.recommendations!.map((r) => r.component_name).join(", ")}. The full plan
          and YAML come after your answers.
        </p>
      )}

      {clarifying && (
        <section className="dcc-fade-in">
          <div style={sectionTitleStyle}>Questions ({questions.length})</div>
          <ol style={{ margin: "6px 0 0 18px", padding: 0, lineHeight: 1.55, fontSize: 12.5, display: "flex", flexDirection: "column", gap: 8 }}>
            {questions.map((q, qi) => (
              <li key={qi}>
                <div style={{ color: "var(--text)", fontWeight: 500 }}>{q.question}</div>
                <div style={{ fontSize: 11, color: "var(--text-muted)" }}>
                  {q.why}
                  {q.default ? ` · default: ${q.default}` : ""}
                </div>
                {q.options && q.options.length > 0 && (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>
                    {q.options.map((o) => (
                      <button
                        key={o}
                        type="button"
                        onClick={() => pickOption(qi, o)}
                        disabled={!onDraftReply}
                        title={onDraftReply ? "Use this answer" : undefined}
                        style={{
                          padding: "2px 8px",
                          fontSize: 11,
                          borderRadius: 999,
                          border: "1px solid var(--border)",
                          background: "transparent",
                          color: "var(--text)",
                          cursor: onDraftReply ? "pointer" : "default",
                        }}
                      >
                        {o}
                      </button>
                    ))}
                  </div>
                )}
              </li>
            ))}
          </ol>
          {onDraftReply && (
            <button
              type="button"
              onClick={() => onDraftReply(clarifyTemplate(questions, parseClarifyDraft(currentDraft ?? "", questions)))}
              style={{
                marginTop: 8,
                display: "inline-flex",
                alignItems: "center",
                gap: 6,
                padding: "6px 10px",
                fontSize: 11.5,
                fontWeight: 600,
                borderRadius: 8,
                border: "1px solid var(--border)",
                background: "transparent",
                color: "var(--cyan)",
                cursor: "pointer",
              }}
            >
              <Send size={11} aria-hidden />
              Answer in the message box
            </button>
          )}
        </section>
      )}

      {!clarifying && answer.walkthroughs && answer.walkthroughs.length > 0 && (
        <section className="dcc-fade-in">
          <div style={sectionTitleStyle}>
            Walkthroughs ({answer.walkthroughs.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 6 }}>
            {answer.walkthroughs.map((w) => (
              <WalkthroughCard key={w.slug} wt={w} />
            ))}
          </div>
        </section>
      )}

      {!clarifying && <FillInBanner answer={answer} />}

      {!clarifying && answer.assumptions?.length > 0 && (
        <section className="dcc-fade-in">
          <div style={sectionTitleStyle}>Assumptions</div>
          <ul style={{ margin: "6px 0 0 18px", padding: 0, lineHeight: 1.55, fontSize: 12 }}>
            {answer.assumptions.map((a, i) => (
              <li key={i}>{a}</li>
            ))}
          </ul>
        </section>
      )}

      {answer.accounts_needed && answer.accounts_needed.length > 0 && <AccountsCard accounts={answer.accounts_needed} />}

      {!clarifying && answer.preview?.document && (
        <DashboardPreviewCard preview={answer.preview} onAskRestyle={onDraftReply} />
      )}

      {!clarifying && answer.recommendations && answer.recommendations.length > 0 && (
        <section className="dcc-fade-in">
          <div style={sectionTitleStyle}>
            Recommended ({answer.recommendations.length})
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 6 }}>
            {answer.recommendations.map((r) => (
              <RecommendationCard key={r.component_name} rec={r} />
            ))}
          </div>
        </section>
      )}

      {answer.shell_script && (
        <section>
          <div style={sectionTitleStyle}>Project scaffold script</div>
          <CodeBlock code={answer.shell_script} lang="bash" />
        </section>
      )}

      {canOfferScaffold && localScript && (
        <section>
          <div style={sectionTitleStyle}>Project scaffold script</div>
          <CodeBlock code={localScript} lang="bash" />
        </section>
      )}

      {canOfferScaffold && !localScript && (
        <button
          type="button"
          onClick={() => setLocalScript(buildScaffoldScript(answer.recommendations ?? [], undefined, answer.assumptions ?? []))}
          disabled={scaffoldDisabled}
          title="Build a ready-to-run scaffold script from these recommendations"
          style={{
            alignSelf: "flex-start",
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            padding: "6px 10px",
            fontSize: 11.5,
            fontWeight: 600,
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "transparent",
            color: "var(--cyan)",
            cursor: scaffoldDisabled ? "not-allowed" : "pointer",
            opacity: scaffoldDisabled ? 0.6 : 1,
          }}
        >
          <Sparkles size={11} aria-hidden />
          Generate scaffold command
        </button>
      )}

      {deployScript && (
        <section>
          <div style={sectionTitleStyle}>Deploy script</div>
          <CodeBlock code={deployScript} lang="bash" />
        </section>
      )}

      {!clarifying &&
        !deployScript &&
        (answer.recommendations?.length ?? 0) > 0 &&
        !(answer.shell_script ?? "").includes("dg plus deploy") && (
          <DeployPanel
            disabled={scaffoldDisabled}
            onRequest={(repo, org, kind) => setDeployScript(buildDeployScript(answer.recommendations ?? [], { repo, org, kind }, answer.assumptions ?? []))}
          />
        )}

      {answer.meta && (
        <p style={{ fontSize: 10, color: "var(--text-dim, var(--text-muted))", margin: 0 }}>
          {answer.meta.model}
          {(answer.meta.elapsed_ms ?? 0) > 0 &&
            ` · ${Math.round((answer.meta.elapsed_ms ?? 0) / 1000)}s, ${answer.meta.claude_calls} model call${answer.meta.claude_calls === 1 ? "" : "s"}`}
          {" "}· in {answer.meta.input_tokens} tok · out{" "}
          {answer.meta.output_tokens} tok
          {(answer.meta.answer_tokens_est ?? 0) > 0 && ` (≈${answer.meta.answer_tokens_est} answer)`}
          {(answer.meta.cache_read_tokens ?? 0) > 0 &&
            ` · ${answer.meta.cache_read_tokens} cached`}
          {" "}· catalog {answer.meta.manifest_total} (full)
          {(answer.meta.schemas_fetched ?? 0) > 0 &&
            ` · ${answer.meta.schemas_fetched} schema${answer.meta.schemas_fetched === 1 ? "" : "s"}`}
          {(answer.meta.readmes_fetched ?? 0) > 0 &&
            ` · ${answer.meta.readmes_fetched} README${answer.meta.readmes_fetched === 1 ? "" : "s"}`}
          {(answer.meta.walkthroughs_fetched ?? 0) > 0 &&
            ` · ${answer.meta.walkthroughs_fetched} walkthrough${answer.meta.walkthroughs_fetched === 1 ? "" : "s"}`}
          {(answer.meta.readme_searches ?? 0) > 0 &&
            ` · ${answer.meta.readme_searches} README search${answer.meta.readme_searches === 1 ? "" : "es"}`}
          {(answer.meta.skill_refs_fetched ?? 0) > 0 &&
            ` · ${answer.meta.skill_refs_fetched} skill ref${answer.meta.skill_refs_fetched === 1 ? "" : "s"}`}
          {(answer.meta.fetches_reused ?? 0) > 0 && ` · ${answer.meta.fetches_reused} reused`}
          {answer.meta.playbooks_matched && answer.meta.playbooks_matched.length > 0 &&
            ` · playbook: ${answer.meta.playbooks_matched.join(", ")}`}
        </p>
      )}
      </div>
    </div>
  );
}

/** "Deploy to Dagster+": builds (in the browser, no agent call) a scaffold script that also creates the GitHub
 *  repo and the Dagster+ GitHub Actions deploy. Nothing typed here is stored or sent anywhere. */
function DeployPanel({
  disabled,
  onRequest,
}: {
  disabled: boolean;
  onRequest: (repo: string, org: string, kind: "serverless" | "hybrid") => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<"serverless" | "hybrid">("serverless");
  const [repo, setRepo] = useState("");
  const [org, setOrg] = useState("");
  const input: React.CSSProperties = {
    flex: 1,
    minWidth: 140,
    padding: "5px 8px",
    fontSize: 12,
    borderRadius: 6,
    border: "1px solid var(--border)",
    background: "transparent",
    color: "var(--text)",
  };
  const btn: React.CSSProperties = {
    alignSelf: "flex-start",
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    padding: "6px 10px",
    fontSize: 11.5,
    fontWeight: 600,
    borderRadius: 8,
    border: "1px solid var(--border)",
    background: "transparent",
    color: "var(--cyan)",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.6 : 1,
  };
  if (!open) {
    return (
      <button type="button" style={btn} disabled={disabled} onClick={() => setOpen(true)}>
        <ExternalLink size={11} aria-hidden />
        Deploy to Dagster+…
      </button>
    );
  }
  return (
    <section className="dcc-fade-in" style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 10 }}>
      <div style={sectionTitleStyle}>Deploy to your Dagster+ org</div>
      <p style={{ fontSize: 12, margin: "4px 0 8px", color: "var(--text-muted)", lineHeight: 1.5 }}>
        This builds a script you run in an empty folder. It sets up the project, asks for the values and keys it needs
        (skip any you don't know yet: they're listed in a SETUP_TODO.md file instead of failing), signs you in to
        Dagster+ in your browser, copies your keys into Dagster+ and deploys. If Docker is running on your computer it
        deploys from there; if not, it puts the project in a private GitHub repo (signing you in to GitHub in the
        browser) and GitHub builds and deploys it. You never copy a token, and nothing you type here leaves your
        browser. It installs uv if it's missing; for the GitHub route it needs git and the GitHub CLI, which a{" "}
        <a href="https://github.com/codespaces" target="_blank" rel="noopener noreferrer" style={{ color: "var(--cyan)" }}>
          GitHub Codespace
        </a>{" "}
        has preinstalled. Need an org?{" "}
        <a href="https://dagster.cloud/signup" target="_blank" rel="noopener noreferrer" style={{ color: "var(--cyan)" }}>
          Start a Dagster+ trial
        </a>
        .
      </p>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 8 }}>
        <select
          style={{ ...input, flex: "0 0 auto", minWidth: 0 }}
          value={kind}
          onChange={(e) => setKind(e.target.value as "serverless" | "hybrid")}
          aria-label="Deployment type"
        >
          <option value="serverless">Serverless (Dagster runs it)</option>
          <option value="hybrid">Hybrid (your own agent)</option>
        </select>
        <input
          style={input}
          placeholder="Project / repo name, e.g. stock-dashboard (optional)"
          value={repo}
          onChange={(e) => setRepo(e.target.value)}
        />
        <input style={input} placeholder="Dagster+ org (optional: picked when you sign in)" value={org} onChange={(e) => setOrg(e.target.value)} />
      </div>
      {kind === "hybrid" && (
        <p style={{ fontSize: 11.5, margin: "0 0 8px", color: "var(--text-muted)", lineHeight: 1.5 }}>
          Hybrid always deploys through GitHub and also needs a running Dagster+ agent and a container registry.
        </p>
      )}
      <button type="button" style={btn} disabled={disabled} onClick={() => onRequest(repo, org, kind)}>
        <Sparkles size={11} aria-hidden />
        Generate deploy script
      </button>
    </section>
  );
}

function AccountsCard({ accounts }: { accounts: AccountNeeded[] }) {
  return (
    <section className="dcc-fade-in">
      <div style={sectionTitleStyle}>Accounts you'll need</div>
      <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12.5, lineHeight: 1.6 }}>
        {accounts.map((a) => {
          const link = signupLink(a);
          return (
            <li key={a.service}>
              {link.url ? (
                <a href={link.url} target="_blank" rel="noopener noreferrer" style={{ color: "var(--cyan)" }}>
                  {link.name}
                  <ExternalLink size={10} aria-hidden style={{ marginLeft: 3, verticalAlign: "-1px" }} />
                </a>
              ) : (
                <strong>{link.name}</strong>
              )}
              {a.why ? <span style={{ color: "var(--text-muted)" }}> — {a.why}</span> : null}
              {a.env_var ? (
                <>
                  {" "}
                  <code style={{ fontSize: 11 }}>{a.env_var}</code>
                </>
              ) : null}
              {a.free_tier ? <span style={{ color: "var(--text-muted)" }}> (free tier)</span> : null}
              {setupSteps(a) && (
                <details style={{ margin: "2px 0 4px" }}>
                  <summary style={{ cursor: "pointer", color: "var(--cyan)", fontSize: 12 }}>How to set it up</summary>
                  <ol style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                    {setupSteps(a)!.map((step, si) => (
                      <li key={si}>
                        {step.split(/`([^`]+)`/).map((part, pi) =>
                          pi % 2 ? (
                            <code key={pi} style={{ fontSize: 11 }}>
                              {part}
                            </code>
                          ) : (
                            part
                          ),
                        )}
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** Renders the agent's sample dashboard with the real html_dashboard template in a sandboxed iframe
 *  (scripts allowed for Chart.js, no same-origin access). */
function DashboardPreviewCard({
  preview,
  onAskRestyle,
}: {
  preview: DashboardPreview;
  onAskRestyle?: (text: string) => void;
}) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const isReport = preview.component === "pdf_report";
  const isSite = preview.component === "static_site";
  const isChat = preview.component === "chatbot";
  const media = preview.component === "transcript" || preview.component === "audio" || preview.component === "video" ? preview.component : null;
  const mediaLabel = media === "transcript" ? "Transcript" : media === "audio" ? "Audio" : media === "video" ? "Video storyboard" : "";

  useEffect(() => {
    let cancelled = false;
    setError(null);
    Promise.all([
      previewIsLocal(preview) ? Promise.resolve("") : loadTemplate(previewTemplateUrl(preview)),
      needsDashboardAssets(preview) ? loadDashboardAssets() : Promise.resolve(undefined),
    ])
      .then(([tpl, assets]) => {
        if (!cancelled) setHtml(renderPreview(tpl, preview, new Date(), assets));
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      cancelled = true;
    };
  }, [preview]);

  const openFull = () => {
    if (!html) return;
    const url = URL.createObjectURL(new Blob([html], { type: "text/html" }));
    window.open(url, "_blank", "noopener");
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const chip = (label: string, text: string) => (
    <button
      key={label}
      type="button"
      onClick={() => onAskRestyle?.(text)}
      style={{
        padding: "2px 8px",
        fontSize: 11,
        borderRadius: 999,
        border: "1px solid var(--border)",
        background: "transparent",
        color: "var(--text)",
        cursor: "pointer",
      }}
    >
      {label}
    </button>
  );

  return (
    <section className="dcc-fade-in">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
        <div style={sectionTitleStyle}>{isReport ? "PDF report preview (sample data)" : isSite ? "Website preview (sample data)" : isChat ? "Chatbot preview (sample conversation)" : media ? `${mediaLabel} preview (sample)` : "Preview (sample data)"}</div>
        {html && (
          <button
            type="button"
            onClick={openFull}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              padding: "3px 8px",
              fontSize: 11,
              borderRadius: 6,
              border: "1px solid var(--border)",
              background: "transparent",
              color: "var(--cyan)",
              cursor: "pointer",
            }}
          >
            <ExternalLink size={11} aria-hidden />
            Open full size
          </button>
        )}
      </div>
      {error ? (
        <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "6px 0 0" }}>Couldn't load the preview: {error}</p>
      ) : html ? (
        <iframe
          title={isReport ? "PDF report preview" : isSite ? "Website preview" : isChat ? "Chatbot preview" : media ? `${mediaLabel} preview` : "Dashboard preview"}
          sandbox="allow-scripts allow-popups"
          srcDoc={html}
          style={{
            width: "100%",
            height: isReport || isSite || media ? 560 : 460,
            marginTop: 6,
            border: "1px solid var(--border)",
            borderRadius: 8,
            background: "#fff",
          }}
        />
      ) : (
        <p style={{ fontSize: 12, color: "var(--text-muted)", margin: "6px 0 0", display: "flex", alignItems: "center", gap: 6 }}>
          <Loader2 size={12} className="dcc-spin" aria-hidden /> Rendering preview…
        </p>
      )}
      {onAskRestyle && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6, alignItems: "center" }}>
          <span style={{ fontSize: 11, color: "var(--text-muted)", marginRight: 2 }}>{isChat || media ? "Change it:" : "Change the look:"}</span>
          {media === "transcript" ? (
            <>
              {chip("Add action items", "Also pull out action items and owners from each transcript.")}
              {chip("Label speakers by name", "Label speakers by name instead of Speaker 1 / Speaker 2.")}
              {chip("Send to Slack", "Post each transcript's summary and action items to Slack.")}
            </>
          ) : media === "audio" ? (
            <>
              {chip("Two hosts", "Make it a two-host conversation instead of one narrator.")}
              {chip("Different voice", "Use a different, warmer voice.")}
              {chip("Shorter episode", "Keep each episode under 3 minutes.")}
            </>
          ) : media === "video" ? (
            <>
              {chip("Vertical 9:16", "Make the videos vertical (9:16) for Reels and Shorts.")}
              {chip("Add narration", "Add a voice-over narration to each clip.")}
              {chip("From product photos", "Animate our product photos instead of generating from text.")}
            </>
          ) : isChat ? (
            <>
              {chip("Use Teams instead", "Make it a Microsoft Teams bot instead of Slack.")}
              {chip("Shorter answers", "Make the bot's answers shorter, with one code snippet at most.")}
              {chip("Add our wiki…", "Also index our internal docs in <Confluence / Notion / Google Drive / GitHub>.")}
              {chip("Ask another question", "Show the bot answering a harder, multi-step question.")}
            </>
          ) : isSite ? (
            <>
              {chip("Dark theme", "Switch the site to the dark theme.")}
              {chip("Light/dark switch", "Add a light/dark mode switch to the site.")}
              {chip("Brand color…", "Use our brand color <hex> as the site's accent.")}
              {chip("Serif font", "Use a serif font for the site.")}
              {preview.site_type === "landing" && chip("Add a sign-up form", "Add a sign-up form to the landing page.")}
              {preview.site_type === "directory" && chip("Rank the items", "Rank the items, highest first, like a leaderboard.")}
              {preview.site_type === "directory" && chip("Add filters", "Add filter chips for the main categories.")}
            </>
          ) : isReport ? (
            <>
              {chip("Brand color…", "Use our brand color <hex> as the report's accent.")}
              {chip("Serif font", "Use a serif font for the report.")}
              {chip("A4 paper", "Make the report A4 instead of Letter.")}
              {chip("Add a logo…", "Put our logo on the report: <https image URL>.")}
            </>
          ) : (
            <>
              {chip("Light theme", "Switch the dashboard to the light theme.")}
              {chip("Navy background", "Make the dashboard background navy blue.")}
              {chip("Light/dark switch", "Add a light/dark mode switch to the page.")}
              {chip("Side by side", "Put the items side by side in one row.")}
              {chip("Brand color…", "Use our brand color <hex> as the accent.")}
              {chip("Serif font", "Use a serif font for the dashboard.")}
            </>
          )}
        </div>
      )}
    </section>
  );
}

function WalkthroughCard({ wt }: { wt: Walkthrough }) {
  return (
    <a
      href={wt.url}
      target="_blank"
      rel="noreferrer"
      style={{
        display: "block",
        border: "1px solid var(--border)",
        borderRadius: 8,
        padding: 10,
        background: "var(--bg-elevated)",
        textDecoration: "none",
        color: "inherit",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 6,
          marginBottom: 4,
        }}
      >
        <span
          style={{
            fontWeight: 700,
            fontSize: 13,
            color: "var(--cyan)",
          }}
        >
          {wt.title}
        </span>
        <span
          style={{
            fontSize: 10,
            fontFamily: "var(--font-mono, monospace)",
            color: "var(--text-muted)",
          }}
        >
          {wt.slug}
        </span>
      </div>
      <p style={{ margin: 0, fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 }}>
        {wt.why}
      </p>
    </a>
  );
}

function RecommendationCard({ rec }: { rec: Recommendation }) {
  return (
    <div
      style={{
        border: "1px solid var(--border)",
        borderRadius: 8,
        padding: 10,
        background: "var(--bg-elevated)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          gap: 6,
          flexWrap: "wrap",
          marginBottom: 4,
        }}
      >
        {rec.component_id ? (
          <a
            href={`/c/${encodeURIComponent(rec.component_id)}`}
            style={{
              fontFamily: "var(--font-mono, monospace)",
              fontWeight: 700,
              fontSize: 13,
              color: "var(--cyan)",
              textDecoration: "none",
            }}
          >
            {rec.component_name}
          </a>
        ) : (
          <span
            style={{
              fontFamily: "var(--font-mono, monospace)",
              fontWeight: 700,
              fontSize: 13,
              color: "var(--text)",
            }}
          >
            {rec.component_name}
          </span>
        )}
        <span
          style={{
            fontSize: 10,
            padding: "1px 6px",
            borderRadius: 999,
            background: "rgba(20, 184, 166, 0.14)",
            color: "var(--teal, #14b8a6)",
            fontWeight: 600,
            letterSpacing: 0.2,
            textTransform: "uppercase",
          }}
        >
          {rec.category}
        </span>
      </div>
      <p style={{ margin: "0 0 8px", fontSize: 12, color: "var(--text-muted)", lineHeight: 1.5 }}>
        {rec.why}
      </p>
      <div style={{ marginBottom: 6 }}>
        <div style={mutedLabelStyle}>Install</div>
        <CodeBlock code={rec.install_command} lang="bash" small />
      </div>
      <div>
        <div style={mutedLabelStyle}>defs.yaml</div>
        <CodeBlock code={rec.defs_snippet} lang="yaml" small />
      </div>
    </div>
  );
}

function CodeBlock({ code, lang, small = false }: { code: string; lang: string; small?: boolean }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  }
  return (
    <div style={{ position: "relative" }}>
      <pre
        style={{
          margin: 0,
          padding: small ? "8px 10px" : "10px 12px",
          fontSize: small ? 11 : 12.5,
          fontFamily: "var(--font-mono, monospace)",
          // Explicit dark surface + light text so it's readable in both
          // light and dark themes. Site's --code-bg maps to the theme's
          // elevated bg which is too close to --text-muted for code to
          // read cleanly.
          background: "#0f172a",
          color: "#e2e8f0",
          border: "1px solid rgba(148, 163, 184, 0.15)",
          borderRadius: 6,
          overflowX: "auto",
          lineHeight: 1.5,
          maxHeight: small ? 140 : 220,
          whiteSpace: "pre",
        }}
      >
        <code data-lang={lang}>{code}</code>
      </pre>
      <button
        type="button"
        onClick={copy}
        title="Copy"
        style={{
          position: "absolute",
          top: 4,
          right: 4,
          padding: "3px 5px",
          borderRadius: 5,
          border: "1px solid rgba(255,255,255,0.2)",
          background: "rgba(15, 23, 42, 0.85)",
          color: "#e2e8f0",
          cursor: "pointer",
          display: "inline-flex",
          alignItems: "center",
          gap: 3,
          fontSize: 10,
        }}
      >
        {copied ? <Check size={10} aria-hidden /> : <Copy size={10} aria-hidden />}
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

const iconBtnStyle: React.CSSProperties = {
  padding: 4,
  borderRadius: 6,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text-muted)",
  cursor: "pointer",
  display: "inline-flex",
  alignItems: "center",
  gap: 3,
};

const sectionTitleStyle: React.CSSProperties = {
  fontSize: 10,
  fontWeight: 700,
  letterSpacing: 0.5,
  textTransform: "uppercase",
  color: "var(--text-muted)",
};

const mutedLabelStyle: React.CSSProperties = {
  fontSize: 10,
  color: "var(--text-muted)",
  marginBottom: 3,
  fontWeight: 600,
};

const shareButtonStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  padding: "4px 8px",
  fontSize: 11,
  borderRadius: 6,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text-muted)",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const starterChipStyle: React.CSSProperties = {
  padding: "6px 10px",
  fontSize: 12,
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text-muted)",
  cursor: "pointer",
  textAlign: "left",
  lineHeight: 1.4,
};

/** Values only the user knows are written as `__ASK_<NAME>__` tokens. They pass `dg check defs`, so say loudly
 *  that the project can't run until they are filled (the setup script asks for each one). */
function FillInBanner({ answer }: { answer: { recommendations?: { defs_snippet?: string }[] | null } }) {
  const tokens = [
    ...new Set((answer.recommendations ?? []).flatMap((r) => (r.defs_snippet ?? "").match(/__ASK_[A-Z0-9_]+__/g) ?? [])),
  ].sort();
  if (!tokens.length) return null;
  return (
    <section
      className="dcc-fade-in"
      role="alert"
      style={{
        border: "1px solid #d97706",
        background: "rgba(217, 119, 6, 0.08)",
        borderRadius: 8,
        padding: "10px 12px",
        fontSize: 12,
        lineHeight: 1.55,
      }}
    >
      <div style={{ fontWeight: 600, marginBottom: 4 }}>
        {tokens.length === 1 ? "1 value" : `${tokens.length} values`} to fill in before this can run
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, margin: "4px 0 6px" }}>
        {tokens.map((t) => (
          <code key={t} className="mono" style={{ fontSize: 11 }}>
            {t}
          </code>
        ))}
      </div>
      <div style={{ color: "var(--text-dim)" }}>
        The setup script asks for each one (or reads <code className="mono">ASK_&lt;NAME&gt;</code> from your shell) and
        lists any you skip. dg check defs passes with them, but runs fail until they're replaced. What each one is: see
        Assumptions.
      </div>
    </section>
  );
}
