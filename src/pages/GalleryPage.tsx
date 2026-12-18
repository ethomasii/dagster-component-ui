import { useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink, Lock } from "lucide-react";
import { PageEyebrow } from "../components/PageEyebrow";
import { PageHeroBand } from "../components/PageHeroBand";
import { CopyButton } from "../components/CopyButton";
import { DCC_PROMPTS } from "../data/dccPrompts";
import { claudeCodeText } from "./PromptsIndex";

/**
 * Gallery of what agents have produced: live sites, dashboards, workbooks and chat built with the
 * DCC agent or the Claude Code skill and kept up to date by Dagster. Entries with a prompt in
 * DCC_PROMPTS show that prompt (to read or copy) and link to the agent's saved answer; the rest
 * were built by hand from the same components. Every live-site prompt (tier 9) has a card here,
 * because /prompts doesn't list them.
 */

type Item = {
  title: string;
  blurb: string;
  /** Omitted for something with no page to open (e.g. a Slack bot). */
  url?: string;
  kind: string;
  signIn?: boolean;
  promptN?: number;
};

const ITEMS: Item[] = [
  { title: "Live earthquake map", kind: "Map", promptN: 67, url: "https://ethomasii.github.io/quake-map/",
    blurb: "Every M2.5+ quake this week from USGS, with an AI summary of the week. Rebuilt hourly." },
  { title: "NYC taxi workbook", kind: "Workbook", url: "https://nyc-taxi-workbook.vercel.app",
    blurb: "A dashboard and notebook-style workbook over NYC taxi trips: charts, filters and drill-down to single trips." },
  { title: "Ask Dagster chat", kind: "Chat agent", promptN: 57, signIn: true, url: "https://ask-dagster-chat.vercel.app",
    blurb: "Answers Dagster questions from a knowledge base Dagster keeps current, cites sources and learns from feedback." },
  { title: "Knowledge workbook", kind: "Workbook", signIn: true, url: "https://ask-dagster-knowledge.vercel.app",
    blurb: "Browse the knowledge base behind the chat: sources, chunks, answers and how each one was rated." },
  { title: "Daily market briefing", kind: "Dashboard", promptN: 63, url: "https://ethomasii.github.io/data-stack-stocks/",
    blurb: "Prices, indicators and news for data and AI infrastructure companies, with an AI read on what changed." },
  { title: "Competitive intel briefing", kind: "Briefing", promptN: 62, url: "https://ethomasii.github.io/competitive-intel/",
    blurb: "Every morning: what the market shipped, blogged or repriced, summarized." },
  { title: "Orchestration adoption dashboard", kind: "Dashboard", promptN: 64, url: "https://ethomasii.github.io/orchestration-pulse/",
    blurb: "Downloads, stars, contributors and community mentions, with a weekly what-moved summary." },
  { title: "Weekly release video", kind: "Video", promptN: 65, url: "https://ethomasii.github.io/release-video/",
    blurb: "An AI-written, AI-made vertical video of the week's releases." },
  { title: "Dagster changelog", kind: "Site", promptN: 66, url: "https://ethomasii.github.io/dagster-changelog/",
    blurb: "Every Dagster release with a plain-English summary of what's new and who should upgrade." },
  { title: "Weekly data engineering blog", kind: "Blog", promptN: 69, url: "https://ethomasii.github.io/data-eng-weekly/",
    blurb: "Each Monday, a post on the five data engineering stories that mattered, written by Claude." },
  { title: "Open-source leaderboard", kind: "Leaderboard", promptN: 71, url: "https://ethomasii.github.io/orchestrator-leaderboard/",
    blurb: "Open-source data tools ranked daily by stars, with releases, issues and a one-line take on each." },
  { title: "Run history", kind: "Dashboard", promptN: 60, url: "https://ethomasii.github.io/ask-dagster-run-history/",
    blurb: "Dagster+ runs over time: trends, failure rates and durations. Hourly." },
  { title: "Ingestion monitor", kind: "Monitoring page", promptN: 58, signIn: true, url: "https://ask-dagster-ingestion.vercel.app",
    blurb: "Every ingestion pipeline's freshness, row counts and failures on one page." },
  { title: "Data quality monitor", kind: "Monitoring page", promptN: 59, signIn: true, url: "https://ask-dagster-quality.vercel.app",
    blurb: "Every asset check's latest result and 30-day pass rate, worst first." },
  { title: "Human review site", kind: "Review page", promptN: 61, signIn: true, url: "https://ask-dagster-reviews.vercel.app",
    blurb: "Agent outputs waiting for a person: approve, edit or reject, and the pipeline continues." },
  { title: "Project landing page", kind: "Site", promptN: 68, url: "https://ethomasii.github.io/dcc-landing/",
    blurb: "A landing page for this component library: an AI-written pitch from the README, live GitHub stats and a sign-up form." },
  { title: "Component directory", kind: "Directory", promptN: 70, url: "https://ethomasii.github.io/dcc-directory/",
    blurb: "Every component in the registry, searchable, with category filters and a page per component." },
  { title: "Ask Dagster in Slack", kind: "Slack bot", promptN: 56,
    blurb: "Answers questions in #ask-dagster from the Dagster docs, kept current by Dagster. It lives in Slack, so there's no page to open." },
  { title: "Live ticket triage feed", kind: "Feed", url: "https://ethomasii.github.io/triage-feed/",
    blurb: "New GitHub issues triaged by an agent every hour. Low-confidence or high-priority ones wait for a person to approve." },
  { title: "Verified answers", kind: "Dashboard", url: "https://ethomasii.github.io/verified-answers/",
    blurb: "An agent's NYC taxi numbers, each one re-computed in the warehouse before it is shown. Weekly." },
  { title: "Bot that learns", kind: "Dashboard", url: "https://ethomasii.github.io/bot-learning/",
    blurb: "What the support bot learned from feedback, updated daily." },
  { title: "55 demo sites", kind: "Demo sites", url: "https://ethomasii.github.io/dcc-demos/",
    blurb: "One site per pipeline request, built by Dagster from the project the DCC agent generated, with sample data. Built once." },
];

const linkStyle = {
  display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600,
  color: "var(--cyan)", textDecoration: "none",
} as const;

export function GalleryPage() {
  return (
    <>
      <PageHeroBand>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "32px 24px 36px" }}>
          <PageEyebrow light>Gallery</PageEyebrow>
          <h1 style={{ fontSize: "clamp(1.75rem, 3.5vw, 2.25rem)", fontWeight: 700, letterSpacing: "-0.02em", margin: "0 0 8px", lineHeight: 1.2, color: "#fff" }}>
            What agents have built
          </h1>
          <p style={{ fontSize: 15, color: "rgba(255,255,255,0.85)", margin: 0, lineHeight: 1.55, maxWidth: 820 }}>
            Sites, dashboards, workbooks and chat, each described in a sentence, built from components by
            the DCC agent or Claude Code, and kept up to date by Dagster on a schedule. Open the real thing,
            read the prompt that built it, or see the agent's answer. More requests are in the{" "}
            <Link to="/prompts" style={{ color: "#67e8f9" }}>prompt library</Link>.
          </p>
        </div>
      </PageHeroBand>
      <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px 48px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(320px, 100%), 1fr))", gap: 16 }}>
          {ITEMS.map((it) => {
            const p = it.promptN ? DCC_PROMPTS.find((x) => x.n === it.promptN) : undefined;
            return (
              <article key={it.title} style={{
                border: "1px solid var(--border)", background: "var(--bg-card)", borderRadius: 12,
                padding: 16, display: "flex", flexDirection: "column", gap: 8,
              }}>
                <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "var(--text-dim)" }}>
                  {it.kind}
                </span>
                <h2 style={{ fontSize: 17, fontWeight: 700, margin: 0, color: "var(--text)" }}>{it.title}</h2>
                <p style={{ fontSize: 14, color: "var(--text-dim)", margin: 0, lineHeight: 1.5, flex: 1 }}>{it.blurb}</p>
                {p ? <PromptBlock text={p.prompt} copyText={claudeCodeText(p)} /> : null}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 14, alignItems: "center" }}>
                  {it.url ? (
                    <a href={it.url} target="_blank" rel="noreferrer" style={linkStyle}>
                      Open {it.signIn ? <Lock size={12} aria-label="company sign-in" /> : <ExternalLink size={12} aria-hidden />}
                    </a>
                  ) : null}
                  {p?.answer ? (
                    <a href={p.answer} target="_blank" rel="noreferrer" style={linkStyle}>
                      Agent&apos;s answer <ArrowRight size={13} aria-hidden />
                    </a>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </>
  );
}

/** The prompt that built a card: collapsed to a toggle, with a copy button once open. */
function PromptBlock({ text, copyText }: { text: string; copyText: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        style={{
          alignSelf: "flex-start", padding: 0, border: "none", background: "transparent",
          color: "var(--cyan)", fontSize: 12, fontWeight: 600, cursor: "pointer",
        }}
      >
        {open ? "Hide the prompt" : "The prompt that built it"}
      </button>
      {open ? (
        <>
          <p style={{
            fontSize: 13, color: "var(--text-muted)", lineHeight: 1.55, margin: 0, whiteSpace: "pre-wrap",
            padding: "10px 12px", borderRadius: 8, background: "var(--bg)", border: "1px solid var(--border)",
          }}>
            {text}
          </p>
          <div><CopyButton text={copyText} label="Copy for Claude Code" /></div>
        </>
      ) : null}
    </div>
  );
}
