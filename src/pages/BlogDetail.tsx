import { useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router-dom";
import { ExamplesMarkdown } from "../components/ExamplesMarkdown";
import { PageHeroBand } from "../components/PageHeroBand";
import { Breadcrumb } from "../components/Breadcrumb";
import { useTheme } from "../theme/ThemeContext";
import {
  BLOG_HTML_HEIGHT_MESSAGE,
  BLOG_HTML_THEME_MESSAGE,
  COMMUNITY_BLOG_RAW_BASE,
  COMMUNITY_BLOG_TREE_WEB,
  blogHtmlPath,
  fetchBlogPostHtml,
  fetchBlogPostMarkdown,
  fetchBlogPosts,
  formatBlogDate,
  prepareBlogHtml,
  stripFrontmatter,
  type BlogPost,
} from "../lib/loadBlogPosts";
import { markdownFirstH1, stripMarkdownFirstH1 } from "../lib/loadCommunityExamples";

export function BlogDetail() {
  const { slug: rawSlug } = useParams<{ slug: string }>();
  const slug = rawSlug ? decodeURIComponent(rawSlug) : "";

  const [md, setMd] = useState<string | null>(null);
  const [meta, setMeta] = useState<BlogPost | null>(null);
  const [err, setErr] = useState<string | null>(null);
  // Rich-HTML mode: the post's `html:` file, or null for a Markdown post or
  // when that file could not be loaded (then the Markdown body is shown).
  const [html, setHtml] = useState<string | null>(null);
  const [htmlPending, setHtmlPending] = useState(false);

  useEffect(() => {
    if (!slug) return;
    let cancelled = false;
    setErr(null);
    setMd(null);
    setHtml(null);
    setHtmlPending(false);
    // Fetch both in parallel — the metadata (title, date, author) comes
    // from the RSS feed; the body comes from the raw markdown file.
    Promise.all([fetchBlogPostMarkdown(slug), fetchBlogPosts()])
      .then(([markdown, posts]) => {
        if (cancelled) return;
        setMd(markdown);
        const found = posts.find((p) => p.slug === slug) ?? null;
        setMeta(found);
        const htmlPath = blogHtmlPath(markdown);
        if (htmlPath) {
          setHtmlPending(true);
          fetchBlogPostHtml(htmlPath)
            .then((page) => {
              if (!cancelled) setHtml(page);
            })
            .catch(() => {
              /* fall back to the Markdown body */
            })
            .finally(() => {
              if (!cancelled) setHtmlPending(false);
            });
        }
      })
      .catch((e: Error) => {
        if (!cancelled) setErr(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [slug]);

  const strippedFrontmatter = useMemo(() => (md ? stripFrontmatter(md) : ""), [md]);
  const titleFromDoc = useMemo(
    () => (strippedFrontmatter ? markdownFirstH1(strippedFrontmatter) : null),
    [strippedFrontmatter],
  );
  const displayTitle = titleFromDoc ?? meta?.title ?? slug;
  const htmlPath = useMemo(() => (md ? blogHtmlPath(md) : null), [md]);
  const body = useMemo(
    () => (titleFromDoc ? stripMarkdownFirstH1(strippedFrontmatter) : strippedFrontmatter),
    [strippedFrontmatter, titleFromDoc],
  );

  return (
    <>
      <PageHeroBand>
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: "28px 24px 32px" }}>
          <Breadcrumb
            crumbs={[
              { label: "Registry", to: "/" },
              { label: "Blog", to: "/blog" },
              { label: md !== null ? displayTitle : "…" },
            ]}
          />
          {md !== null && (
            <>
              <h1
                style={{
                  fontSize: "clamp(1.75rem, 4vw, 2.25rem)",
                  fontWeight: 700,
                  letterSpacing: "-0.03em",
                  margin: "0 0 10px",
                  lineHeight: 1.2,
                  color: "#fff",
                }}
              >
                {displayTitle}
              </h1>
              {meta && (
                <p style={{ color: "rgba(255,255,255,0.75)", margin: 0, fontSize: 14 }}>
                  {formatBlogDate(meta.date)} · {meta.author}
                </p>
              )}
            </>
          )}
          {md === null && !err && (
            <h1 style={{ fontSize: "clamp(1.75rem, 4vw, 2.25rem)", fontWeight: 700, margin: 0, color: "#fff" }}>
              Loading…
            </h1>
          )}
        </div>
      </PageHeroBand>

      <main
        style={{
          maxWidth: 1200,
          margin: "0 auto",
          padding: "28px 24px 96px",
        }}
      >
      {err && (
        <div
          style={{
            padding: 16,
            borderRadius: 8,
            border: "1px solid var(--border)",
            background: "var(--bg-card)",
          }}
        >
          <strong>Could not load post.</strong>
          <div
            style={{
              color: "var(--text-muted)",
              fontSize: 14,
              marginTop: 6,
            }}
          >
            {err}
          </div>
          <div style={{ marginTop: 10 }}>
            <a
              href={`${COMMUNITY_BLOG_RAW_BASE}/${encodeURIComponent(slug)}.md`}
              target="_blank"
              rel="noreferrer"
              style={{ color: "var(--text)", textDecoration: "underline" }}
            >
              Read on GitHub
            </a>
            {" · "}
            <a
              href={COMMUNITY_BLOG_TREE_WEB}
              target="_blank"
              rel="noreferrer"
              style={{ color: "var(--text)", textDecoration: "underline" }}
            >
              All posts on GitHub
            </a>
          </div>
        </div>
      )}

      {md !== null && (
        <>
          {html !== null && htmlPath ? (
            <BlogHtmlFrame html={html} path={htmlPath} title={displayTitle} />
          ) : htmlPending ? (
            <div style={{ color: "var(--text-muted)", fontSize: 14 }}>Loading…</div>
          ) : (
            <article className="doc-viewer-markdown" style={{ fontSize: 16 }}>
              <ExamplesMarkdown className="doc-viewer-markdown">
                {body}
              </ExamplesMarkdown>
            </article>
          )}
          <hr
            style={{
              margin: "48px 0 20px",
              border: "none",
              borderTop: "1px solid var(--border)",
            }}
          />
          <div style={{ color: "var(--text-muted)", fontSize: 13 }}>
            Source:{" "}
            <a
              href={`${COMMUNITY_BLOG_RAW_BASE}/${encodeURIComponent(slug)}.md`}
              target="_blank"
              rel="noreferrer"
              style={{ color: "var(--text-muted)" }}
            >
              {slug}.md
            </a>
          </div>
        </>
      )}
      </main>
    </>
  );
}

/**
 * A rich-HTML post in a sandboxed iframe (scripts and new-tab links only; no
 * same-origin access to this site). The page reports its height so the
 * iframe grows to fit with no inner scrollbar, and follows the site theme.
 */
function BlogHtmlFrame({ html, path, title }: { html: string; path: string; title: string }) {
  const { theme } = useTheme();
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(900);
  // Build srcdoc with the theme at first render only; later theme changes are
  // sent as a message, so toggling the theme does not reload the page.
  const initialTheme = useRef(theme);
  const srcDoc = useMemo(
    () => prepareBlogHtml(html, path, initialTheme.current),
    [html, path],
  );

  useEffect(() => {
    function onMessage(e: MessageEvent) {
      if (e.source !== frameRef.current?.contentWindow) return;
      const d = e.data as { type?: string; height?: unknown } | null;
      if (d?.type !== BLOG_HTML_HEIGHT_MESSAGE || typeof d.height !== "number") return;
      if (d.height > 0 && d.height < 200000) setHeight(Math.ceil(d.height));
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  useEffect(() => {
    frameRef.current?.contentWindow?.postMessage({ type: BLOG_HTML_THEME_MESSAGE, theme }, "*");
  }, [theme]);

  return (
    <iframe
      ref={frameRef}
      title={title}
      srcDoc={srcDoc}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      allow="fullscreen"
      allowFullScreen
      scrolling="no"
      style={{
        display: "block",
        width: "100%",
        height,
        border: "1px solid var(--border)",
        borderRadius: 14,
        background: "var(--bg-card)",
      }}
    />
  );
}
