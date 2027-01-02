import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { DownloadButton, Feature, TopicCards, usePageTitle, Walkthrough, Wide } from "../components/DesignerParts";
import { PageEyebrow } from "../components/PageEyebrow";
import { PageHeroBand } from "../components/PageHeroBand";
import { useCatalog } from "../context/CatalogContext";
import { DESIGNER_DOWNLOAD_URL, DESIGNER_META, DESIGNER_SOURCE_URL } from "../data/designer";

/** The picture at the top: pieces of the real app, in front of its map. */
function Showpiece() {
  const cards = [
    { at: "clean", title: "It spots the mess in your data", w: 608, h: 598, alt: "Designer suggests to drop 3 duplicate rows, trim spaces in the names and fix the capitals of the cities" },
    { at: "chart", title: "Ask your numbers, get a chart", w: 800, h: 505, alt: "Bar chart of the five best sellers in December, which the shop's chat bot drew" },
    { at: "checks", title: "It knows what is worth checking", w: 1268, h: 384, alt: "Suggested checks for a table of customers: no blank customer numbers, names or email addresses" },
  ];
  return (
    <div className="designer-show">
      <img className="designer-show-map" src="/designer/hero-map.webp" width={2000} height={1164} alt="Designer's map of a small shop, with its orders, sales, help documents and agents connected by lines" />
      {cards.map((c) => (
        <figure key={c.at} className={`designer-show-card designer-show-${c.at}`}>
          <figcaption>{c.title}</figcaption>
          <img src={`/designer/hero-${c.at}.webp`} width={c.w} height={c.h} alt={c.alt} />
        </figure>
      ))}
    </div>
  );
}

/** `/designer`: what Dagster Designer is, and why it goes well with this registry. */
export function DesignerPage() {
  const { catalogTotal } = useCatalog();
  usePageTitle(DESIGNER_META.title);

  return (
    <div className="designer-page">
      <PageHeroBand>
        <div className="designer-hero">
          <PageEyebrow light>Dagster Designer</PageEyebrow>
          <h1>Drag it. Click it. Or just ask.</h1>
          <p>
            Dagster Designer is one app for the whole job: bring your data in, clean it, check it, and turn it into dashboards and
            reports that stay up to date. No code to write. No Python or Dagster to set up.
          </p>
          <div className="designer-actions">
            <DownloadButton />
            <a href="#how" className="designer-btn designer-btn--quiet">See how easy it is</a>
          </div>
          <p className="designer-small">Free, for Mac (Apple Silicon), Windows and Linux. A community project by Eric Thomas, like this registry.</p>
          <Showpiece />
        </div>
      </PageHeroBand>

      <div className="designer-band" id="how">
        <section className="designer-wrap" aria-labelledby="install-title">
          <h2 id="install-title" className="designer-big">One install. Dagster is already inside.</h2>
          <p className="designer-lead">
            You don't need Python, a command line or a developer's computer. The app brings everything a new project needs. You work with
            boxes, forms and tables, and Dagster does the running behind the scenes.
          </p>
          <dl className="designer-numbers">
            <div><dt>340+</dt><dd>places to get data from: files, databases, apps and web services</dd></div>
            <div><dt>{catalogTotal > 0 ? catalogTotal.toLocaleString() : "Hundreds of"}</dt><dd>ready-made components, each with a form to fill in</dd></div>
            <div><dt>160+</dt><dd>templates, if you would rather start from one</dd></div>
          </dl>
        </section>
      </div>

      <div className="designer-wrap">
        <h2 className="designer-big">From a messy file to a report you can trust</h2>

        <Feature
          id="ingest" title="Bring your data in" picture="sources" size={[1760, 1278]}
          alt="The Add data window: a search box, the most used sources such as files, Google Sheets, a database table and Stripe, then the rest by subject"
          more={{ to: "/designer/ingestions", label: "More about bringing data in" }}
        >
          A spreadsheet, a database, Salesforce, Stripe, a web address. Pick where your data is, fill in a short form, and it's on your map.
        </Feature>

        <section className="designer-wide" aria-labelledby="clean">
          <h3 id="clean">Clean it with your rows in front of you</h3>
          <p>
            Designer reads your table and suggests what to fix: duplicate rows, stray spaces, capitals that don't match. One click takes a
            suggestion, and you see the result right away. Combine, filter, split and summarize the same way. This part needs no AI.
          </p>
          <a href="/designer/clean.webp" target="_blank" rel="noreferrer" aria-label="Clean it with your rows in front of you: open the picture">
            <img
              src="/designer/clean.webp" width={2432} height={1440} loading="lazy" className="designer-shot"
              alt="A table of customers in Designer. On the left, suggestions: drop 3 duplicate rows, trim spaces in the names, split the email addresses, fix the capitals of the cities"
            />
          </a>
        </section>

        <Feature
          id="watch-data" title="Know when your data is wrong" picture="checks" size={[1344, 1360]}
          alt="Suggested checks for the customers table, such as at least 31 rows, and no blank customer number, name or email address. Four are ticked"
          points={["See every table that isn't checked yet", "Get a Slack, Teams or email message when a step fails"]}
          more={{ to: "/designer/monitors", label: "More about checking your data" }}
        >
          Designer looks at each table and suggests checks that fit it. Tick the ones you want, and they run with your data.
        </Feature>
      </div>

      <div className="designer-band">
        <div className="designer-wrap">
          <h2 className="designer-big">Then give people something they'll want to open</h2>
          <p className="designer-lead">
            Dashboards, online workbooks, small apps, blogs and slides, made by your pipeline and made again when the data changes.
          </p>
          <Wide
            id="dashboards" title="A dashboard that answers when you click it" picture="apps-dashboard" size={[2000, 1709]}
            alt="A dashboard for Copper and Clay: four big numbers, sales each week, where people buy, best sellers, and which kinds of products go to which city"
          >
            Click a slice, and every other chart follows. Start from a template, pick your table, and it's a web page you can share.
          </Wide>
          <Feature
            id="apps" title="A small app for your colleagues" picture="apps-form" size={[807, 762]}
            alt="The window Share orders as an app: a title, what it's for, and three things people can choose, a date range, a status and an item"
          >
            They pick a date, a status or a product on a web page, and get their rows. There is nothing for them to install.
          </Feature>
          <Feature
            id="look" title="Everything in your company's look" picture="branding-two" size={[2000, 1233]}
            alt="The same December report for two made-up companies, one in terracotta and one in teal: a title slide, a web page, a slide with a chart and an email each"
            more={{ to: "/designer/apps", label: "More about apps, dashboards and reports" }}
          >
            Set your colors, logo and templates once. Charts, slides, pages, emails, and Word, Excel and PDF files all follow.
          </Feature>
        </div>
      </div>

      <div className="designer-wrap">
        <h2 className="designer-big">Use dbt? See everything around your models.</h2>
        <p className="designer-lead">Bring your projects from dbt Cloud or Git, one or several. They stay ordinary dbt projects.</p>
        <Wide
          id="dbt-lineage" title="From the load to the dashboard, on one screen" picture="dbt-lineage" size={[2000, 650]}
          alt="Lineage of a dbt project: three loads fill its source tables, which feed staging models, order totals and best customers, and then a weekly report, a dashboard and a model in another dbt project"
        >
          See what fills each table and who reads every model. Run them as one, as soon as the data is in.
        </Wide>
        <Feature
          id="dbt-steps" title="Write a model without writing SQL" picture="dbt-steps" size={[2060, 1035]}
          alt="A dbt model opened as five steps: keep some rows, totals for each city, a new column, a rank and a sort, next to the rows they give"
          more={{ to: "/designer/dbt", label: "More about dbt" }}
        >
          Filter, group and join with your real rows next to it. It's saved as plain dbt SQL anyone can read.
        </Feature>
      </div>

      <div className="designer-band">
        <div className="designer-wrap">
          <h2 className="designer-big">Coming from Airflow, Data Factory or Alteryx? You'll feel at home.</h2>
          <p className="designer-lead">
            You still work with boxes, lines and tables. Underneath, every step is a file you can keep in Git, so a change can be reviewed,
            compared and undone.
          </p>

          <section className="designer-wide" aria-labelledby="migrate">
            <h3 id="migrate">Bring your pipelines with you</h3>
            <p>
              Pick the file you exported, and Claude Code rewrites it as steps you can open and change. This is one of Alteryx's own weekly
              challenges, moved in about three minutes: all ten totals match the answer saved in the Alteryx file.
            </p>
            <Walkthrough name="walk-migrate" label="An Alteryx workflow is imported into Dagster Designer, appears on the map as steps, and gives the same ten totals." note="The workflow is one of Alteryx's public weekly challenges." />
            <Link to="/designer/migrate" className="designer-more">More about moving, for eleven tools <ArrowRight size={16} aria-hidden /></Link>
          </section>

          <Feature
            id="git" title="Git and CI/CD, without learning them first" picture="git" size={[1280, 1250]}
            alt="Designer's Commit changes window: one changed file, a message, and the choice to open a pull request"
          >
            Save to GitHub from the app, or open a pull request so a colleague can look first. Designer can set up the repository so every
            save goes out to Dagster+ by itself. You need a GitHub account, and a Dagster+ one to run it there.
          </Feature>
        </div>
      </div>

      <div className="designer-wrap">
        <h2 className="designer-big">Rather not click? Just ask.</h2>
        <p className="designer-lead">AI can do any of this for you, inside Designer or from the AI app you already use. You see every step it adds.</p>

        <Feature
          id="ask" title="Ask inside Designer" picture="ask" size={[1472, 1206]}
          alt="Dagster AI's plan in four steps: tidy the customers, count them by city, warn when the list is empty, and run it every Monday at 8. Below it are the buttons Cancel and Add to my project"
        >
          Say what you want in your own words. Dagster AI looks at your data and shows you its plan. Nothing is added until you say yes.
        </Feature>

        <section className="designer-wide" aria-labelledby="outside">
          <h3 id="outside">Or ask from Claude, Codex or VS Code</h3>
          <p>
            Connect the AI you already have, and watch the steps appear on your map. Here, Claude is asked for an agent that finds late
            orders and writes each customer a kind note. It had built and tested it 83 seconds later.
          </p>
          <figure className="designer-clip">
            <video
              className="designer-shot" src="/designer/build.mp4" poster="/designer/build.webp" width={1664} height={936}
              autoPlay={!window.matchMedia("(prefers-reduced-motion: reduce)").matches} muted loop playsInline controls preload="metadata"
              aria-label="Claude Code on the left is asked for an agent that writes notes about late orders. On the right, its steps appear on Designer's map."
            />
            <figcaption>A real recording, played faster. The shop in these pictures, Copper and Clay, is made up.</figcaption>
          </figure>
        </section>
      </div>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="better-title">
          <h2 id="better-title" className="designer-big">It helps you make it better</h2>
          <p className="designer-lead">Designer tells you what it sees, in plain words.</p>
          <div className="designer-pairs designer-pairs--three">
            <div><h3>Your runs</h3><p>Explains why one failed, and can fix it. You see every changed line, and can undo it.</p></div>
            <div><h3>Your code</h3><p>Select a few lines in the built-in editor and ask what they do, or how to improve them.</p></div>
            <div><h3>Before you publish</h3><p>Finds what works on your computer but won't on Dagster+.</p></div>
          </div>
        </section>
      </div>

      <div className="designer-wrap">
        <h2 className="designer-big">When you're ready for AI agents, they live here too</h2>
        <p className="designer-lead">They sit on the same map as your data, and run on the same schedules.</p>

        <Feature
          id="chat" title="Ask your numbers anything" picture="chat" size={[960, 1230]}
          alt="A chat with the shop's own bot. Asked for the five best sellers this month, it lists them with their numbers and draws a bar chart"
        >
          Give your team a chat bot that looks in your tables and documents, answers in plain words and draws the chart. They can ask it in
          Slack.
        </Feature>

        <Feature
          id="inbox" title="Hand over the work that eats your morning" picture="agent" size={[1940, 1342]}
          alt="An agent called Inbox drawn as connected steps, with its number of runs, what it cost, how long it takes and how many answers were rated good"
          points={[
            "See what each step was given, what it said and what it cost",
            "Test it on examples, and again after every change",
            "Have it wait for a person's yes, in Designer or in Slack",
          ]}
          more={{ to: "/designer/agents", label: "More about agents" }}
        >
          This one sorts the shop's messages, checks the facts and drafts the replies. You can look at everything it did.
        </Feature>
      </div>

      <div className="designer-band">
        <div className="designer-wrap">
          <h2 className="designer-big">Delete Designer tomorrow. Your work still runs.</h2>
          <p className="designer-lead">
            What you make is a normal Dagster project: YAML and Python in a folder, built from the components on this site. It's yours.
            Already have a Dagster project? Open it, and see it on the map.
          </p>
        </div>
      </div>

      <section className="designer-wrap" aria-labelledby="closer">
        <h2 id="closer" className="designer-big">Take a closer look</h2>
        <p className="designer-lead">There is a lot more to each part.</p>
        <TopicCards />
      </section>

      <section className="designer-wrap designer-wrap--next" aria-labelledby="good-to-know">
        <h2 id="good-to-know">Good to know</h2>
        <dl className="designer-facts">
          <div>
            <dt>Your computer will ask if you trust it</dt>
            <dd>
              The installers aren't signed yet. On a Mac, open the app once, then choose Open Anyway under System Settings, Privacy &amp;
              Security. On Windows, choose More info, then Run anyway.
            </dd>
          </div>
          <div>
            <dt>AI is optional</dt>
            <dd>
              Loading, cleaning, checking and scheduling work without it. Asking for things, AI steps and moving from another tool need an AI,
              and its maker may charge for that.
            </dd>
          </div>
          <div>
            <dt>It moves fast</dt>
            <dd>
              New versions come out often. Each lists what changed on the{" "}
              <a href={DESIGNER_DOWNLOAD_URL} target="_blank" rel="noreferrer">download page</a>. The code is{" "}
              <a href={DESIGNER_SOURCE_URL} target="_blank" rel="noreferrer">on GitHub</a>.
            </dd>
          </div>
        </dl>
      </section>

      <PageHeroBand>
        <section className="designer-end" aria-labelledby="try-it">
          <h2 id="try-it">Try it with a sample shop</h2>
          <p>Customers and orders are included, so you can look around without connecting anything.</p>
          <div className="designer-actions">
            <DownloadButton />
            <Link to="/?browse=all" className="designer-btn designer-btn--quiet">Browse the components</Link>
          </div>
        </section>
      </PageHeroBand>
    </div>
  );
}
