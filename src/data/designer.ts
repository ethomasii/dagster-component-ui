/** Dagster Designer: the desktop app that builds with this registry's components (`/designer`). */
export const DESIGNER_DOWNLOAD_URL = "https://github.com/eric-thomas-dagster/dagster-designer-desktop/releases/latest";
export const DESIGNER_SOURCE_URL = "https://github.com/eric-thomas-dagster/dagster_designer";

/** Page title, description and picture. vite.config.ts writes them into designer.html, for search engines and link previews. */
export const DESIGNER_META = {
  title: "Dagster Designer: data pipelines you can drag, click or ask for",
  description:
    "Bring data in, clean it, check it and run it on a schedule, without writing code or setting up Python. A free app for Mac, Windows and Linux. What you make is a normal Dagster project.",
  image: "/designer/social.jpg",
};
