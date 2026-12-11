import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { AlertCircle, FileText, Loader2, MessageSquarePlus, Sparkles } from "lucide-react";
import { DccAgentReadOnlyThread, type ThreadItem } from "../components/DccAgentWidget";
import { fetchShare, threadToMarkdown } from "../lib/dccAgentShare";
import { loadStoredThread, saveStoredThread } from "../lib/dccAgentThreadStore";

/**
 * A DCC Agent conversation someone shared (/dcc-agent/share/:id). Read-only; "Continue this chat"
 * copies it into the visitor's own chat (the /dcc-agent page), where follow-ups go to the agent
 * with the original conversation's context. The original stays unchanged.
 */
export function DccAgentSharedPage() {
  const { id = "" } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<{ title: string | null; created_at: string; thread: ThreadItem[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    fetchShare<ThreadItem>(id)
      .then((d) => live && setData(d))
      .catch((e) => live && setError(e?.message || String(e)));
    return () => {
      live = false;
    };
  }, [id]);

  const continueChat = () => {
    if (!data) return;
    if (
      loadStoredThread().length > 0 &&
      !window.confirm("This replaces the conversation in your own DCC Agent chat. Continue?")
    ) {
      return;
    }
    saveStoredThread(data.thread);
    navigate("/dcc-agent");
  };

  const copyMarkdown = async () => {
    if (!data) return;
    try {
      await navigator.clipboard.writeText(threadToMarkdown(data.thread, data.title || "DCC Agent conversation"));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked: nothing useful to do */
    }
  };

  return (
    <div style={{ maxWidth: 860, margin: "0 auto", padding: "28px 16px 48px", boxSizing: "border-box" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16, flexWrap: "wrap" }}>
        <Sparkles size={20} color="var(--cyan)" aria-hidden />
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1 style={{ margin: 0, fontSize: 20, fontWeight: 700 }}>Shared DCC Agent conversation</h1>
          {data && (
            <p style={{ margin: "2px 0 0", fontSize: 13, color: "var(--text-muted)" }}>
              Shared {new Date(data.created_at).toLocaleString()} · read-only snapshot
            </p>
          )}
        </div>
        {data && (
          <>
            <button type="button" onClick={() => void copyMarkdown()} style={buttonStyle}>
              <FileText size={13} aria-hidden /> {copied ? "Copied" : "Copy as Markdown"}
            </button>
            <button type="button" onClick={continueChat} style={{ ...buttonStyle, ...primaryStyle }}>
              <MessageSquarePlus size={13} aria-hidden /> Continue this chat
            </button>
          </>
        )}
      </div>

      {!data && !error && (
        <p style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--text-muted)", fontSize: 13 }}>
          <Loader2 size={14} className="spin" aria-hidden /> Loading the conversation…
        </p>
      )}
      {error && (
        <div className="callout-help" style={{ borderLeftColor: "var(--error)" }}>
          <p style={{ margin: 0, fontWeight: 600, display: "flex", alignItems: "center", gap: 6, fontSize: 13 }}>
            <AlertCircle size={14} aria-hidden /> Couldn't open this conversation
          </p>
          <p style={{ margin: "6px 0 0", fontSize: 12, color: "var(--text-muted)" }}>{error}</p>
        </div>
      )}
      {data && (
        <div
          style={{
            border: "1px solid var(--border-strong)",
            borderRadius: 16,
            background: "var(--bg-card)",
            padding: 16,
          }}
        >
          <DccAgentReadOnlyThread thread={data.thread} />
        </div>
      )}
    </div>
  );
}

const buttonStyle: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 6,
  padding: "7px 12px",
  fontSize: 12,
  fontWeight: 600,
  borderRadius: 8,
  border: "1px solid var(--border)",
  background: "transparent",
  color: "var(--text)",
  cursor: "pointer",
};

const primaryStyle: React.CSSProperties = {
  border: "none",
  background: "linear-gradient(135deg, var(--accent) 0%, #5b21b6 100%)",
  color: "#fff",
};
