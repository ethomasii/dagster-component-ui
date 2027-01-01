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

/** A page about one part of Designer. vite.config.ts makes an .html with its title and picture for each; vercel.json serves it. */
export const DESIGNER_TOPICS = [
  {
    path: "/designer/ingestions", name: "Bring data in", card: "/designer/card-ingestions.webp",
    teaser: "340+ sources, one short form each, and a page that shows how every load is going.",
    title: "Bring data in with Dagster Designer: 340+ sources, no code",
    description: "Files, databases, apps and web services. Pick a source, fill in a short form, and see how every load is going. Runs on a schedule, a new file or another step.",
  },
  {
    path: "/designer/monitors", name: "Check your data", card: "/designer/card-monitors.webp",
    teaser: "Checks that fit your tables, in a few clicks. Also for databases you didn't build.",
    title: "Data quality checks in Dagster Designer: suggested for you, in a few clicks",
    description: "Designer looks at a table and suggests checks that fit it. Twenty kinds of check, results over time, and a message when something is wrong.",
  },
  {
    path: "/designer/map", name: "The map", card: "/designer/card-map.webp",
    teaser: "Every step and how it connects. Click one to see its rows and change it.",
    title: "The map in Dagster Designer: your whole pipeline on one screen",
    description: "See every step, what feeds it and how it went. Click a step to look at its rows, clean them or change its settings. Drag in a new one.",
  },
  {
    path: "/designer/dbt", name: "dbt", card: "/designer/card-dbt.webp",
    teaser: "Your dbt projects side by side, and what loads and uses every model.",
    title: "dbt in Dagster Designer: your models, and everything around them",
    description: "Bring in dbt projects from dbt Cloud or Git. See every model from the load that fills it to the dashboard that reads it, run what changed, and read your tests as sentences.",
  },
  {
    path: "/designer/apps", name: "Apps, dashboards and reports", card: "/designer/card-apps.webp",
    teaser: "Dashboards, workbooks, small apps, blogs and slides, made from your data in your company's look.",
    title: "Apps, dashboards and reports in Dagster Designer, in your company's look",
    description: "Turn a table into a dashboard, an online workbook, a small app, a blog or a set of slides. Set your colors, logo and templates once, and everything your pipelines make uses them.",
  },
  {
    path: "/designer/agents", name: "AI agents", card: "/designer/card-agents.webp",
    teaser: "Say what they may do and spend, have them wait for your yes, test them, and see every answer.",
    title: "AI agents in Dagster Designer: build them, limit them, test them",
    description: "Start from a ready-made agent or draw your own. Test it on examples, set what it may do and spend, have it wait for a yes, and see every answer it gave.",
  },
  {
    path: "/designer/migrate", name: "Move from another tool", card: "/designer/card-migrate.webp",
    teaser: "Airflow, Data Factory, SSIS, Alteryx and more. Pick what you have, and get steps you can open.",
    title: "Move to Dagster from Airflow, Data Factory, SSIS or Alteryx with Dagster Designer",
    description: "Export your jobs, pick the file, and get a Dagster project you can open, change and test. Works for eleven tools. See what comes over, and what needs you.",
  },
  {
    path: "/designer/dagster-plus", name: "Work with Dagster+", card: "/designer/card-dagster-plus.webp",
    teaser: "Open what's live, change it, try it on your computer, and send it back.",
    title: "Change what runs on Dagster+ with Dagster Designer, and try it first",
    description: "Sign in to your Dagster+ organization, edit or add steps, schedules and checks, test them on your own computer with the same keys, and publish as a pull request.",
  },
] as const;
