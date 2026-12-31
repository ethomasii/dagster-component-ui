/** Dagster Designer: the desktop app that builds with this registry's components (`/designer`). */
export const DESIGNER_DOWNLOAD_URL = "https://github.com/eric-thomas-dagster/dagster-designer-desktop/releases/latest";
export const DESIGNER_SOURCE_URL = "https://github.com/eric-thomas-dagster/dagster_designer";

/** Page title, description and picture. vite.config.ts writes them into designer.html, for search engines and link previews. */
export const DESIGNER_META = {
  title: "Dagster Designer: build pipelines and AI agents without writing code",
  description:
    "A free desktop app for Mac, Windows and Linux. Pick a template or a component, fill in a short form, and see your data at every step. What you make is a normal Dagster project.",
  image: "/designer/social.jpg",
};
