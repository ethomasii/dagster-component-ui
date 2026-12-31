import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

/** The catalog home's one pointer to Dagster Designer. */
export function DesignerCard() {
  return (
    <section style={{ maxWidth: 1200, margin: "0 auto", padding: "24px 24px 28px" }}>
      <Link to="/designer" className="registry-card designer-card">
        <img src="/designer/map-small.webp" alt="" width={480} height={300} loading="lazy" />
        <span className="designer-card-text">
          <strong>Rather not write YAML? Use these components in Dagster Designer.</strong>
          <span>
            A free app for Mac, Windows and Linux. Pick a component, fill in a short form, and see your data at every step.
          </span>
        </span>
        <span className="designer-card-more">
          See what it does <ArrowRight size={16} aria-hidden />
        </span>
      </Link>
    </section>
  );
}
