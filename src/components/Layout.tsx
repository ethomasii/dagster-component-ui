import { useEffect, useRef, useState } from "react";
import type { CSSProperties, ReactNode } from "react";
import { Link, useLocation } from "react-router-dom";
import { ChevronDown, Menu, Rss, Search, X } from "lucide-react";
import { DccAgentWidget } from "./DccAgentWidget";

// GitHub's Octocat mark — inline SVG since lucide-react dropped brand icons for licensing.
function GithubIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden
    >
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.09 3.29 9.4 7.86 10.93.58.11.79-.25.79-.56v-2c-3.2.7-3.87-1.36-3.87-1.36-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.71.08-.71 1.16.08 1.77 1.19 1.77 1.19 1.04 1.78 2.73 1.26 3.4.96.1-.75.4-1.27.73-1.56-2.55-.29-5.24-1.28-5.24-5.7 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18.92-.26 1.9-.39 2.88-.39s1.96.13 2.88.39c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.12 3.05.74.81 1.19 1.84 1.19 3.1 0 4.43-2.7 5.4-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.68.8.56C20.22 21.4 23.5 17.09 23.5 12 23.5 5.65 18.35.5 12 .5z" />
    </svg>
  );
}
import { useCatalog } from "../context/CatalogContext";
import { COMMUNITY_BLOG_FEED_URL } from "../lib/loadBlogPosts";
import { ThemeToggle } from "./ThemeToggle";

type ExternalNavItem = { href: string; label: string };

const externalNav: ExternalNavItem[] = [
  {
    href: "https://github.com/eric-thomas-dagster/dagster-component-templates",
    label: "GitHub",
  },
];

function navPillStyle(active: boolean): CSSProperties {
  return {
    padding: "7px 11px",
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 500,
    color: active ? "var(--text)" : "var(--text-muted)",
    background: active ? "rgba(124, 58, 237, 0.15)" : "transparent",
    textDecoration: "none",
    whiteSpace: "nowrap",
  };
}

/**
 * Learn dropdown — groups the less-used nav items (Categories, CLIs, Blog, AI assistants,
 * Dagster+ guide) under one top-level menu. Click-based (mobile-friendly).
 * Closes on outside-click and Escape.
 */
function LearnDropdown() {
  const loc = useLocation();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const active =
    loc.pathname === "/ai-assistants" ||
    loc.pathname === "/dagster-plus" ||
    loc.pathname.startsWith("/blog") ||
    loc.pathname.startsWith("/skills") ||
    loc.pathname.startsWith("/vendors") ||
    loc.pathname.startsWith("/categories") ||
    loc.pathname.startsWith("/cli");

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!rootRef.current) return;
      if (!rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    // Close on route change so mid-navigation doesn't leave the menu open.
    setOpen(false);
  }, [loc.pathname]);

  const itemStyle: CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 10,
    padding: "10px 14px",
    borderRadius: 6,
    fontSize: 14,
    color: "var(--text)",
    textDecoration: "none",
    whiteSpace: "nowrap",
  };

  const subLabelStyle: CSSProperties = {
    fontSize: 12,
    color: "var(--text-muted)",
    fontWeight: 400,
  };

  return (
    <div ref={rootRef} className="learn-dropdown" style={{ position: "relative" }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        style={{
          ...navPillStyle(active),
          display: "inline-flex",
          alignItems: "center",
          gap: 4,
          border: "none",
          background: active ? "rgba(124, 58, 237, 0.15)" : "transparent",
          cursor: "pointer",
          fontFamily: "inherit",
        }}
      >
        Learn
        <ChevronDown
          size={14}
          strokeWidth={2}
          style={{
            transition: "transform 120ms ease",
            transform: open ? "rotate(180deg)" : "rotate(0deg)",
          }}
        />
      </button>
      {open && (
        <div
          role="menu"
          className="learn-dropdown-menu"
          style={{
            position: "absolute",
            top: "calc(100% + 6px)",
            right: 0,
            minWidth: 260,
            padding: 6,
            borderRadius: 10,
            border: "1px solid var(--border)",
            background: "var(--bg-card)",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.16)",
            zIndex: 60,
            display: "flex",
            flexDirection: "column",
            gap: 2,
          }}
        >
          <Link
            to="/categories"
            role="menuitem"
            style={itemStyle}
            title="Browse by component category"
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 500 }}>Categories</span>
              <span style={subLabelStyle}>ai, transformation, integration, sensor, …</span>
            </div>
          </Link>
          <Link
            to="/cli"
            role="menuitem"
            style={itemStyle}
            title="Standalone Dagster+ CLI scripts"
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 500 }}>CLIs</span>
              <span style={subLabelStyle}>Sync catalog views and metrics, pull credit usage</span>
            </div>
          </Link>
          <Link
            to="/blog"
            role="menuitem"
            style={itemStyle}
            title="Long-form posts on this component registry"
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 500 }}>Blog</span>
              <span style={subLabelStyle}>Design essays + component tours</span>
            </div>
            <a
              href={COMMUNITY_BLOG_FEED_URL}
              target="_blank"
              rel="noreferrer"
              onClick={(e) => e.stopPropagation()}
              title="RSS feed"
              style={{
                marginLeft: "auto",
                display: "inline-flex",
                alignItems: "center",
                padding: 6,
                borderRadius: 4,
                color: "var(--text-muted)",
                textDecoration: "none",
              }}
              aria-label="Subscribe to RSS feed"
            >
              <Rss size={14} strokeWidth={2} />
            </a>
          </Link>
          <Link
            to="/skills"
            role="menuitem"
            style={itemStyle}
            title="Claude Agent Skills (SKILL.md) published in this registry"
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 500 }}>Skills</span>
              <span style={subLabelStyle}>Agent Skills (SKILL.md) for Claude Code</span>
            </div>
          </Link>
          <Link
            to="/vendors"
            role="menuitem"
            style={itemStyle}
            title="Vendor landing pages — components and walkthroughs per platform"
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 500 }}>Vendors</span>
              <span style={subLabelStyle}>Per-platform component + walkthrough pages</span>
            </div>
          </Link>
          <Link
            to="/ai-assistants"
            role="menuitem"
            style={itemStyle}
            title="Claude, Cursor, GitHub Copilot workflows"
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 500 }}>AI assistants</span>
              <span style={subLabelStyle}>
                Claude, Cursor, Copilot — dagster-component init
              </span>
            </div>
          </Link>
          <Link
            to="/dagster-plus"
            role="menuitem"
            style={itemStyle}
            title="Deploy catalog components to Dagster+"
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 500 }}>Dagster+</span>
              <span style={subLabelStyle}>Deploy guide from the CLI repo</span>
            </div>
          </Link>
          <a
            href="https://docs.dagster.io"
            target="_blank"
            rel="noreferrer"
            role="menuitem"
            style={itemStyle}
            title="Official Dagster documentation"
          >
            <div style={{ display: "flex", flexDirection: "column" }}>
              <span style={{ fontWeight: 500 }}>Dagster docs</span>
              <span style={subLabelStyle}>docs.dagster.io</span>
            </div>
          </a>
        </div>
      )}
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const loc = useLocation();
  const { openSearchPalette } = useCatalog();
  // Phone-width nav menu (the links collapse behind a menu button below 860px; see index.css).
  const [navOpen, setNavOpen] = useState(false);
  useEffect(() => {
    setNavOpen(false);
  }, [loc.pathname]);

  return (
    <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column" }}>
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          borderBottom: "1px solid var(--border)",
          background: "var(--header-bg)",
          backdropFilter: "blur(12px)",
        }}
      >
        <div
          className="site-header-inner"
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            padding: "14px 24px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 16,
          }}
        >
          <Link
            to="/"
            aria-label="Eric's Dagster Component Registry home"
            className="site-brand"
            style={{
              display: "flex",
              alignItems: "center",
              gap: 0,
              textDecoration: "none",
              color: "var(--text)",
              minWidth: 0,
              flexShrink: 0,
            }}
          >
            <span
              style={{
                display: "inline-flex",
                flexWrap: "nowrap",
                alignItems: "center",
                gap: 0,
                whiteSpace: "nowrap",
                lineHeight: 1.2,
                minWidth: 0,
              }}
            >
              <span className="brand-name-eric brand-name-eric--masthead">Eric&rsquo;s</span>
              <span
                style={{
                  fontWeight: 600,
                  letterSpacing: "-0.02em",
                  fontSize: "clamp(12px, 2.1vw, 15px)",
                  marginLeft: "0.18em",
                }}
              >
                Dagster Component Registry
              </span>
            </span>
          </Link>
          <nav
            className={navOpen ? "site-nav site-nav--open" : "site-nav"}
            style={{ display: "flex", alignItems: "center", gap: 2, flexWrap: "nowrap" }}
          >
            <div className="site-nav-tools" style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={() => openSearchPalette()}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "7px 11px",
                  borderRadius: 8,
                  border: "1px solid var(--border)",
                  background: "var(--bg-card)",
                  color: "var(--text-muted)",
                  fontSize: 14,
                  fontWeight: 500,
                }}
                title="Search catalog (⌘K)"
              >
                <Search size={16} strokeWidth={2} aria-hidden />
                <span className="site-search-label">Search</span>
                <span className="kbd site-search-kbd" style={{ marginLeft: 2 }}>
                  ⌘K
                </span>
              </button>
              <ThemeToggle />
              <button
                type="button"
                className="site-nav-menu-btn"
                onClick={() => setNavOpen((v) => !v)}
                aria-expanded={navOpen}
                aria-controls="site-nav-links"
                aria-label={navOpen ? "Close menu" : "Open menu"}
                title="Menu"
              >
                {navOpen ? <X size={18} strokeWidth={1.75} /> : <Menu size={18} strokeWidth={1.75} />}
              </button>
            </div>
            <div
              id="site-nav-links"
              className="site-nav-links"
            >
            <Link
              to="/designer"
              style={navPillStyle(loc.pathname.startsWith("/designer"))}
              title="Dagster Designer: a free app to build with these components without writing code"
            >
              Designer
            </Link>
            <Link
              to="/examples"
              style={{
                padding: "7px 11px",
                borderRadius: 8,
                fontSize: 14,
                fontWeight: 500,
                color: loc.pathname.startsWith("/examples") ? "var(--text)" : "var(--text-muted)",
                background: loc.pathname.startsWith("/examples")
                  ? "rgba(124, 58, 237, 0.15)"
                  : "transparent",
                textDecoration: "none",
                whiteSpace: "nowrap",
              }}
            >
              Examples
            </Link>
            <Link
              to="/agentic"
              style={navPillStyle(loc.pathname.startsWith("/agentic"))}
              title="Components that implement or support an agent loop — agents, agentic_pipeline, MCP tool servers, approval gates, chat-platform agent wiring"
            >
              Agentic
            </Link>
            <Link
              to="/prompts"
              style={navPillStyle(loc.pathname.startsWith("/prompts"))}
              title="Example pipeline prompts to send to the DCC agent or Claude Code"
            >
              Prompts
            </Link>
            <Link
              to="/gallery"
              style={navPillStyle(loc.pathname.startsWith("/gallery"))}
              title="Sites, dashboards, workbooks and chat that agents built and Dagster keeps up to date"
            >
              Gallery
            </Link>
            <Link
              to="/get-started"
              style={navPillStyle(loc.pathname === "/get-started")}
              title="Install the CLI and add templates (uvx or pip)"
            >
              Get started
            </Link>
            <LearnDropdown />
            {externalNav.map((item) => {
              const isGithub = item.label === "GitHub";
              return (
                <a
                  key={item.href}
                  href={item.href}
                  target="_blank"
                  rel="noreferrer"
                  aria-label={item.label}
                  title={item.label}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    padding: isGithub ? "8px 10px" : "8px 14px",
                    borderRadius: 8,
                    fontSize: 14,
                    fontWeight: 500,
                    color: "var(--text-muted)",
                    textDecoration: "none",
                  }}
                >
                  {isGithub ? <GithubIcon size={18} /> : item.label}
                </a>
              );
            })}
            </div>
          </nav>
        </div>
      </header>
      <main style={{ flex: 1 }}>{children}</main>
      <footer
        style={{
          borderTop: "1px solid var(--border)",
          padding: "32px 24px",
          marginTop: "auto",
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: "0 auto",
            display: "flex",
            flexWrap: "wrap",
            gap: 16,
            justifyContent: "space-between",
            alignItems: "center",
            color: "var(--text-dim)",
            fontSize: 13,
          }}
        >
          <span>
            Data from{" "}
            <a href="https://github.com/eric-thomas-dagster/dagster-component-templates">
              dagster-component-templates
            </a>
            .
          </span>
          <span>Open source · MIT</span>
        </div>
      </footer>
      {loc.pathname !== "/dcc-agent" && <DccAgentWidget />}
    </div>
  );
}
