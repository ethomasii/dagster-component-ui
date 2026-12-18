import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, ExternalLink } from "lucide-react";

/**
 * Overview for the DCC agent's example pages (public/dcc-examples/<slug>.json, generated from the agent's saved
 * answer and the project it built: the same sources as each demo site's "How it works" page). Leads with what the
 * pipeline is, a diagram of its components, why each one is there and what it needs to run, before the build steps.
 */

export type DccExampleInfo = {
  n: number;
  title: string;
  theme: string;
  useCase: string;
  summary: string;
  /** Generated SVG (text escaped at generation); styled by `.dcc-diagram` in index.css. */
  diagramSvg: string;
  alsoInProject: string[];
  components: { name: string; why: string }[];
  accounts: { service: string; envVar: string; why: string }[];
  assumptions: string[];
  demoUrl: string | null;
  aboutUrl: string | null;
  answerUrl: string | null;
};

/** Loads the overview for a slug; null when there is none (most non-DCC examples). */
export function useDccExampleInfo(slug: string): DccExampleInfo | null {
  const [info, setInfo] = useState<DccExampleInfo | null>(null);
  useEffect(() => {
    setInfo(null);
    if (!slug.startsWith("dcc_")) return;
    let cancelled = false;
    fetch(`/dcc-examples/${encodeURIComponent(slug)}.json`)
      .then((r) => (r.ok && (r.headers.get("content-type") ?? "").includes("json") ? r.json() : null))
      .then((j) => { if (!cancelled && j && typeof j.title === "string") setInfo(j as DccExampleInfo); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [slug]);
  return info;
}

const btn = {
  display: "inline-flex", alignItems: "center", gap: 6, padding: "9px 14px", borderRadius: 10,
  fontSize: 14, fontWeight: 600, textDecoration: "none",
} as const;

/** Hero content: theme, the summary and the three ways in. */
export function DccExampleHero({ info }: { info: DccExampleInfo }) {
  return (
    <>
      {info.theme ? (
        <span style={{
          display: "inline-block", margin: "4px 0 10px", padding: "3px 10px", borderRadius: 99,
          background: "rgba(255,255,255,0.16)", color: "#fff", fontSize: 12, fontWeight: 600,
        }}>
          {info.theme}
        </span>
      ) : null}
      <p style={{ fontSize: 16, color: "rgba(255,255,255,0.9)", margin: "0 0 16px", lineHeight: 1.55, maxWidth: 860 }}>
        {info.summary}
      </p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
        {info.demoUrl ? (
          <a href={info.demoUrl} target="_blank" rel="noreferrer" style={{ ...btn, background: "#fff", color: "#3b2fc4" }}>
            Open the demo site <ExternalLink size={14} aria-hidden />
          </a>
        ) : null}
        {info.answerUrl ? (
          <a href={info.answerUrl} target="_blank" rel="noreferrer"
            style={{ ...btn, color: "#fff", border: "1.5px solid rgba(255,255,255,0.6)" }}>
            The agent&apos;s full answer <ArrowRight size={14} aria-hidden />
          </a>
        ) : null}
        <Link to={`/prompts?q=${encodeURIComponent(info.title)}`}
          style={{ ...btn, color: "#fff", border: "1.5px solid rgba(255,255,255,0.6)" }}>
          The prompt <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
    </>
  );
}

const h2 = { fontSize: 20, fontWeight: 700, margin: "36px 0 10px", color: "var(--text)" } as const;
const cell = { padding: "9px 8px", borderBottom: "1px solid var(--border)", textAlign: "left", verticalAlign: "top" } as const;
const th = { ...cell, color: "var(--text-dim)", fontWeight: 600, fontSize: 13 } as const;

/** Body sections: use case, diagram, components and why, what it needs. */
export function DccExampleOverview({ info }: { info: DccExampleInfo }) {
  return (
    <div style={{ fontSize: 15, lineHeight: 1.6, color: "var(--text-muted)" }}>
      {info.useCase ? (
        <>
          <h2 style={{ ...h2, marginTop: 0 }}>The use case</h2>
          <p style={{ margin: 0 }}>{info.useCase}</p>
        </>
      ) : null}

      {info.diagramSvg ? (
        <>
          <h2 style={h2}>What the pipeline runs</h2>
          <div className="dcc-diagram" dangerouslySetInnerHTML={{ __html: info.diagramSvg }} />
          <p style={{ fontSize: 13, color: "var(--text-dim)", margin: "8px 0 0" }}>
            Each box is a component in the project the agent built: its name (an asset, a check, or what starts the
            run), then the component type. Arrows follow the data. Dashed boxes are the optional site: the static_site component that publishes the dashboard, and the sample data the demo feeds it. In production the site reads the pipeline's own output (the dashed arrow) instead.
            {info.alsoInProject.length ? ` Also in the project: ${info.alsoInProject.join(", ")}.` : ""}
          </p>
        </>
      ) : null}

      {info.components.length ? (
        <>
          <h2 style={h2}>Why each component is there</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
              <thead><tr><th style={th}>Component</th><th style={th}>Why the agent chose it</th></tr></thead>
              <tbody>
                {info.components.map((c, i) => (
                  <tr key={i}>
                    <td style={{ ...cell, color: "var(--text)", whiteSpace: "nowrap" }}>{c.name}</td>
                    <td style={cell}>{c.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {info.accounts.length ? (
        <>
          <h2 style={h2}>What it needs to run for real</h2>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
              <thead><tr><th style={th}>Service</th><th style={th}>Env var</th><th style={th}>Used for</th></tr></thead>
              <tbody>
                {info.accounts.map((a, i) => (
                  <tr key={i}>
                    <td style={{ ...cell, color: "var(--text)" }}>{a.service}</td>
                    <td style={cell}><code className="mono" style={{ fontSize: 12.5 }}>{a.envVar}</code></td>
                    <td style={cell}>{a.why}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      ) : null}

      {info.assumptions.length ? (
        <>
          <h2 style={h2}>Check before the first run</h2>
          <ul style={{ margin: 0, paddingLeft: 20 }}>
            {info.assumptions.map((a, i) => <li key={i} style={{ margin: "4px 0" }}>{a}</li>)}
          </ul>
        </>
      ) : null}

      {info.aboutUrl ? (
        <p style={{ fontSize: 13, color: "var(--text-dim)", margin: "20px 0 0" }}>
          The demo site shows this pipeline&apos;s output on sample data.{" "}
          <a href={info.aboutUrl} target="_blank" rel="noreferrer" style={{ color: "var(--cyan)" }}>How that data was made</a>.
        </p>
      ) : null}
    </div>
  );
}
