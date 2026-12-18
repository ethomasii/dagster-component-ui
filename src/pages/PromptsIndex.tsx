import { useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowRight, Search, Sparkles } from "lucide-react";
import { PageEyebrow } from "../components/PageEyebrow";
import { PageHeroBand } from "../components/PageHeroBand";
import { CopyButton } from "../components/CopyButton";
import { DCC_PROMPTS, DCC_PROMPT_TIERS, type DccPrompt } from "../data/dccPrompts";
import { requestOpenDccWidget } from "../lib/openDccWidget";

const SKILL_ID = "dagster-community-components";

/** First line of the "Copy for Claude Code" text: points Claude Code at the skill. */
const CLAUDE_CODE_PREFIX = `Use the ${SKILL_ID} skill to build this as a Dagster project from community components.`;

const TIER_ACCENTS = ["#8b5cf6", "#22d3ee", "#34d399", "#fbbf24", "#f472b6", "#60a5fa", "#fb923c"];

/** Tier whose prompts each built a live site. They're listed on /gallery, next to what they built. */
export const LIVE_SITE_TIER = 9;

const TIERS: { id: number; label: string }[] = Object.entries(DCC_PROMPT_TIERS)
  .map(([k, label]) => ({ id: Number(k), label }))
  .filter((t) => t.id !== LIVE_SITE_TIER)
  .sort((a, b) => a.id - b.id);

const LISTED = DCC_PROMPTS.filter((p) => p.tier !== LIVE_SITE_TIER);
const LIVE_SITE_COUNT = DCC_PROMPTS.length - LISTED.length;

export function claudeCodeText(p: DccPrompt): string {
  return `${CLAUDE_CODE_PREFIX}\n\n${p.prompt}`;
}

/**
 * `/prompts` — the DCC agent test prompts (src/data/dccPrompts.ts) as a "try these" list,
 * grouped by tier. Each card can send the prompt to the site's DCC agent widget, copy it for
 * Claude Code (prefixed with a line naming the dagster-community-components skill), or link to
 * the matching example page with its setup script.
 */
export function PromptsIndex() {
  const [params, setParams] = useSearchParams();
  const qParam = params.get("q") ?? "";
  const tierParam = params.get("tier") ?? "";

  const setParam = (key: string, next: string) => {
    const p = new URLSearchParams(params);
    const t = next.trim();
    if (t) p.set(key, t); else p.delete(key);
    setParams(p, { replace: true });
  };

  const sections = useMemo(() => {
    const q = qParam.trim().toLowerCase();
    return TIERS
      .filter((t) => !tierParam || String(t.id) === tierParam)
      .map((t) => ({
        ...t,
        accent: TIER_ACCENTS[(t.id - 1) % TIER_ACCENTS.length],
        items: DCC_PROMPTS.filter((p) => p.tier === t.id).filter((p) => {
          if (!q) return true;
          return `${p.n} ${p.title} ${p.prompt}`.toLowerCase().includes(q);
        }),
      }))
      .filter((s) => s.items.length > 0);
  }, [qParam, tierParam]);

  const total = LISTED.length;
  const visibleCount = sections.reduce((n, s) => n + s.items.length, 0);

  return (
    <>
      <PageHeroBand>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 24px 36px" }}>
          <PageEyebrow light>Prompts</PageEyebrow>
          <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap", margin: "0 0 8px" }}>
            <h1 style={{ fontSize: "clamp(1.75rem, 3.5vw, 2.25rem)", fontWeight: 700, letterSpacing: "-0.02em", margin: 0, lineHeight: 1.2, color: "#fff" }}>
              Prompts to try
            </h1>
            <span style={{ fontSize: 14, color: "rgba(255,255,255,0.7)", fontVariantNumeric: "tabular-nums" }}>
              {total} prompts
            </span>
          </div>
          <p style={{ fontSize: 15, color: "rgba(255,255,255,0.85)", margin: "0 0 12px", lineHeight: 1.55, maxWidth: 820 }}>
            Real requests the DCC agent was tested on, from easy pipelines to monitoring pages. Each links to the agent's saved answer. Send one to the DCC agent on this site, or
            copy it into Claude Code with the{" "}
            <Link to={`/skills/${SKILL_ID}`} style={{ color: "#67e8f9" }}>dagster-community-components skill</Link>{" "}
            installed.
          </p>
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.65)", margin: "0 0 24px", lineHeight: 1.5, maxWidth: 820 }}>
            Where a prompt has an example page, that page has a ready-made setup script that builds
            the project and checks it loads with{" "}
            <code className="mono" style={{ fontSize: 12, background: "rgba(255,255,255,0.14)", color: "#fff" }}>dg check defs</code>.
            You still need your own credentials to run the pipelines against real services.
          </p>
          <p style={{ fontSize: 13, color: "rgba(255,255,255,0.65)", margin: "-12px 0 24px", lineHeight: 1.5, maxWidth: 820 }}>
            The {LIVE_SITE_COUNT} prompts that built live sites are on the{" "}
            <Link to="/gallery" style={{ color: "#67e8f9" }}>Gallery</Link>, next to what they built.
          </p>

          <form
            onSubmit={(e) => e.preventDefault()}
            style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", marginBottom: 16 }}
          >
            <div style={{
              display: "flex", alignItems: "center", gap: 10,
              flex: "1 1 220px", minWidth: 0,
              padding: "10px 14px", borderRadius: 10,
              border: "1px solid var(--border)", background: "var(--bg-card)",
            }}>
              <Search size={18} strokeWidth={2} style={{ color: "var(--text-dim)", flexShrink: 0 }} aria-hidden />
              <input
                type="search"
                value={qParam}
                onChange={(e) => setParam("q", e.target.value)}
                placeholder={`Filter ${total} prompts`}
                aria-label="Filter prompts"
                style={{
                  flex: 1, minWidth: 0,
                  border: "none", background: "transparent",
                  color: "var(--text)", fontSize: 14, outline: "none",
                }}
              />
            </div>
            {(qParam || tierParam) ? (
              <button
                type="button"
                onClick={() => setParams(new URLSearchParams(), { replace: true })}
                style={{
                  padding: "10px 14px", borderRadius: 10,
                  border: "1px solid rgba(255,255,255,0.3)", background: "rgba(255,255,255,0.12)",
                  color: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer",
                }}
              >
                Clear filters
              </button>
            ) : null}
          </form>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {TIERS.map((t) => {
              const active = tierParam === String(t.id);
              const count = LISTED.filter((p) => p.tier === t.id).length;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setParam("tier", active ? "" : String(t.id))}
                  style={{
                    padding: "5px 10px", borderRadius: 999,
                    border: `1px solid ${active ? "#67e8f9" : "rgba(255,255,255,0.3)"}`,
                    background: active ? "rgba(103, 232, 249, 0.18)" : "rgba(255,255,255,0.12)",
                    color: active ? "#67e8f9" : "rgba(255,255,255,0.85)",
                    fontSize: 12, fontWeight: 600, cursor: "pointer",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {t.label} <span style={{ opacity: 0.75 }}>· {count}</span>
                </button>
              );
            })}
          </div>
        </div>
      </PageHeroBand>

      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px 64px" }}>
        <p style={{ fontSize: 13, color: "var(--text-dim)", margin: "0 0 20px" }}>
          Showing {visibleCount} of {total}
        </p>

        {sections.map((s) => (
          <section
            key={s.id}
            style={{
              marginBottom: 28,
              padding: "26px 28px",
              borderRadius: 20,
              border: "1px solid var(--border)",
              background: `linear-gradient(165deg, ${s.accent}14 0%, var(--bg-card) 38%)`,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 18 }}>
              <span style={{ width: 9, height: 9, borderRadius: 999, background: s.accent, flexShrink: 0 }} aria-hidden />
              <h2 style={{ fontSize: 20, fontWeight: 700, letterSpacing: "-0.01em", margin: 0 }}>
                {s.label}
              </h2>
              <span style={{ fontSize: 13, color: "var(--text-dim)", fontVariantNumeric: "tabular-nums" }}>
                {s.items.length}
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(340px, 100%), 1fr))", gap: 16 }}>
              {s.items.map((p) => (
                <PromptCard key={p.n} p={p} />
              ))}
            </div>
          </section>
        ))}
        {sections.length === 0 ? (
          <p style={{ color: "var(--text-muted)", marginTop: 24 }}>
            No prompts match the current filter. Clear filters to see all {total}.
          </p>
        ) : null}
      </div>
    </>
  );
}

function PromptCard({ p }: { p: DccPrompt }) {
  const [expanded, setExpanded] = useState(false);
  const long = p.prompt.length > 260;

  return (
    <article
      style={{
        display: "flex",
        flexDirection: "column",
        gap: 10,
        padding: "16px 18px",
        borderRadius: 14,
        border: "1px solid var(--border)",
        background: "var(--bg-card)",
      }}
    >
      <h3 style={{ fontSize: 15, fontWeight: 600, margin: 0, display: "flex", gap: 8, alignItems: "baseline" }}>
        <span style={{ color: "var(--text-dim)", fontVariantNumeric: "tabular-nums", fontWeight: 500 }}>{p.n}.</span>
        {p.title}
      </h3>
      <p
        style={{
          fontSize: 13,
          color: "var(--text-muted)",
          lineHeight: 1.55,
          margin: 0,
          whiteSpace: "pre-wrap",
          ...(expanded || !long
            ? {}
            : { display: "-webkit-box", WebkitLineClamp: 4, WebkitBoxOrient: "vertical" as const, overflow: "hidden" }),
        }}
      >
        {p.prompt}
      </p>
      {long ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
          style={{
            alignSelf: "flex-start",
            padding: 0,
            border: "none",
            background: "transparent",
            color: "var(--cyan)",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          {expanded ? "Show less" : "Show full prompt"}
        </button>
      ) : null}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: "auto", paddingTop: 4, alignItems: "center" }}>
        {p.answer ? null : (
        <button
            type="button"
            onClick={() => requestOpenDccWidget(p.prompt)}
            title="Open the DCC agent on this page and send this prompt"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              padding: "6px 10px",
              borderRadius: 8,
              border: "1px solid rgba(124, 58, 237, 0.5)",
              background: "rgba(124, 58, 237, 0.15)",
              color: "var(--text)",
              fontSize: 12,
              fontWeight: 600,
              cursor: "pointer",
            }}
          >
            <Sparkles size={14} aria-hidden />
            Ask the DCC agent
          </button>
        )}
        <CopyButton text={claudeCodeText(p)} label="Copy for Claude Code" />
        {p.example ? (
          <Link
            to={`/examples/${encodeURIComponent(p.example)}`}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 12,
              fontWeight: 600,
              color: "var(--cyan)",
              textDecoration: "none",
            }}
          >
            Example + setup script <ArrowRight size={13} aria-hidden />
          </Link>
        ) : null}
        {p.answer ? (
          <a
            href={p.answer}
            target="_blank"
            rel="noreferrer"
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: "var(--cyan)", textDecoration: "none" }}
          >
            Agent&apos;s answer <ArrowRight size={13} aria-hidden />
          </a>
        ) : null}
        {p.site ? (
          <a
            href={p.site}
            target="_blank"
            rel="noreferrer"
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: "var(--cyan)", textDecoration: "none" }}
          >
            Live site <ArrowRight size={13} aria-hidden />
          </a>
        ) : null}
        {p.demo && !p.site ? (
          <a
            href={p.demo}
            target="_blank"
            rel="noreferrer"
            title="Built by Dagster from this prompt's project, with sample data"
            style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, color: "var(--cyan)", textDecoration: "none" }}
          >
            Demo site <ArrowRight size={13} aria-hidden />
          </a>
        ) : null}
      </div>
    </article>
  );
}
