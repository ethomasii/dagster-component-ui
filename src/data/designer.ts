/** Dagster Designer: the desktop app that builds with this registry's components (`/designer`). */
export const DESIGNER_DOWNLOAD_URL = "https://github.com/eric-thomas-dagster/dagster-designer-desktop/releases/latest";
export const DESIGNER_SOURCE_URL = "https://github.com/eric-thomas-dagster/dagster_designer";

/** Page title, description and picture. vite.config.ts writes them into designer.html, for search engines and link previews. */
export const DESIGNER_META = {
  title: "Dagster Designer: say what you need, watch AI build it",
  description:
    "Turn a sentence into a working data pipeline or AI agent, and see every step on a map. A free app for Mac, Windows and Linux. What you make is a normal Dagster project.",
  image: "/designer/social.jpg",
};
