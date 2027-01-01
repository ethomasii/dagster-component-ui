import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Download } from "lucide-react";
import { DESIGNER_DOWNLOAD_URL, DESIGNER_TOPICS } from "../data/designer";

export function DownloadButton() {
  return (
    <a href={DESIGNER_DOWNLOAD_URL} target="_blank" rel="noreferrer" className="designer-btn">
      <Download size={18} aria-hidden /> Download the app
    </a>
  );
}

/** One thing the app does: words next to a real screenshot. */
export function Feature({ id, title, picture, alt, size, points, more, children }: {
  id: string;
  title: string;
  picture: string;
  alt: string;
  size: [number, number];
  points?: string[];
  /** The page that says more about it. */
  more?: { to: string; label: string };
  children: ReactNode;
}) {
  return (
    <section className="designer-feature" aria-labelledby={id}>
      <div>
        <h3 id={id}>{title}</h3>
        <p>{children}</p>
        {points && <ul>{points.map((p) => <li key={p}>{p}</li>)}</ul>}
        {more && <Link to={more.to} className="designer-more">{more.label} <ArrowRight size={16} aria-hidden /></Link>}
      </div>
      <a href={`/designer/${picture}.webp`} target="_blank" rel="noreferrer" aria-label={`${title}: open the picture`}>
        <img
          src={`/designer/${picture}.webp`} alt={alt} width={size[0]} height={size[1]} loading="lazy"
          className={size[0] > 1.3 * size[1] ? "designer-shot" : "designer-shot designer-shot--tall"}
        />
      </a>
    </section>
  );
}

/** Like Feature, for a picture that needs the full width. */
export function Wide({ id, title, picture, alt, size, children }: { id: string; title: string; picture: string; alt: string; size: [number, number]; children: ReactNode }) {
  return (
    <section className="designer-wide" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <p>{children}</p>
      <a href={`/designer/${picture}.webp`} target="_blank" rel="noreferrer" aria-label={`${title}: open the picture`}>
        <img src={`/designer/${picture}.webp`} width={size[0]} height={size[1]} loading="lazy" className="designer-shot" alt={alt} />
      </a>
    </section>
  );
}

/** A short film of the real app, with what happens written under it. */
export function Walkthrough({ name, label, note = "The shop, Copper and Clay, is made up." }: { name: string; label: string; note?: string }) {
  return (
    <figure className="designer-clip designer-walk">
      <video
        className="designer-shot" src={`/designer/${name}.mp4`} poster={`/designer/${name}.webp`} width={1280} height={775}
        autoPlay={!window.matchMedia("(prefers-reduced-motion: reduce)").matches} muted loop playsInline controls preload="metadata" aria-label={label}
      />
      <figcaption>Recorded in the real app, with the waiting cut short. {note}</figcaption>
    </figure>
  );
}

/** The browser tab's title, for as long as the page is open. */
export function usePageTitle(title: string) {
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = title;
    return () => { document.title = "Eric's Dagster Component Registry"; };
  }, [title]);
}

/** Cards to the pages that go deeper. */
export function TopicCards({ except }: { except?: string }) {
  return (
    <nav className="designer-topics" aria-label="More about Designer">
      {DESIGNER_TOPICS.filter((t) => t.path !== except).map((t) => (
        <Link key={t.path} to={t.path} className="registry-card designer-topic">
          <img src={t.card} alt="" width={640} height={360} loading="lazy" />
          <strong>{t.name}</strong>
          <span>{t.teaser}</span>
        </Link>
      ))}
    </nav>
  );
}
