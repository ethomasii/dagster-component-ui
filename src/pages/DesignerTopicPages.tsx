import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft } from "lucide-react";
import { DownloadButton, Feature, TopicCards, usePageTitle, Walkthrough, Wide } from "../components/DesignerParts";
import { PageHeroBand } from "../components/PageHeroBand";
import { DESIGNER_TOPICS } from "../data/designer";

/** A page about one part of Designer, for people who want to know more than /designer says. */
function Topic({ path, heading, intro, small, children }: { path: string; heading: string; intro: string; small?: string; children: ReactNode }) {
  const topic = DESIGNER_TOPICS.find((t) => t.path === path)!;
  usePageTitle(topic.title);
  return (
    <div className="designer-page">
      <PageHeroBand>
        <div className="designer-hero designer-hero--topic">
          <Link to="/designer" className="designer-back"><ArrowLeft size={16} aria-hidden /> Dagster Designer</Link>
          <h1>{heading}</h1>
          <p>{intro}</p>
          <div className="designer-actions"><DownloadButton /></div>
          {small && <p className="designer-small">{small}</p>}
        </div>
      </PageHeroBand>
      {children}
      <section className="designer-band" aria-labelledby="more-pages">
        <div className="designer-wrap">
          <h2 id="more-pages">See the rest</h2>
          <TopicCards except={path} />
        </div>
      </section>
      <PageHeroBand>
        <div className="designer-end">
          <h2>Try it on your own data</h2>
          <p>Free for Mac, Windows and Linux. Python and Dagster come with it.</p>
          <div className="designer-actions"><DownloadButton /><Link to="/designer" className="designer-btn designer-btn--quiet">All of Designer</Link></div>
        </div>
      </PageHeroBand>
    </div>
  );
}

const Pairs = ({ items, three }: { items: [string, string][]; three?: boolean }) => (
  <div className={`designer-pairs${three ? " designer-pairs--three" : ""}`}>
    {items.map(([title, text]) => <div key={title}><h3>{title}</h3><p>{text}</p></div>)}
  </div>
);

export function DesignerIngestionsPage() {
  return (
    <Topic
      path="/designer/ingestions" heading="Get your data in, without writing a connector"
      intro="Pick where the data is, fill in a short form and press Run. Then one page tells you how every load is going."
    >
      <section className="designer-wrap" aria-labelledby="watch">
        <h2 id="watch">From a file to a table, start to finish</h2>
        <p className="designer-lead">Databases, apps and web services work the same way.</p>
        <Walkthrough name="walk-ingestions" label="A file with suppliers is added in Dagster Designer, run, and opened to see its 12 rows come in." />

        <Feature
          id="sources" title="340+ places to get data from" picture="sources" size={[1760, 1278]}
          alt="The Add data window: files, Google Sheets, databases, web services, Stripe, HubSpot and many more"
          points={["Files: CSV, Excel, JSON and Parquet, from your computer, the web or cloud storage", "Databases and warehouses", "Apps such as Stripe, HubSpot, Salesforce and Google Sheets", "Any web service"]}
        >
          Search for it, or browse by what it is for.
        </Feature>
        <Feature
          id="form" title="A form that only asks what it needs" picture="ing-form" size={[1520, 1360]}
          alt="The form to read a database table, asking for a name, a connection and the table"
          points={["Set up a login once and use it again everywhere", "Passwords and keys stay out of the project's code", "Already connected to Dagster+? Copy the keys you have there", "Or say what you want, and AI fills in the form. It never fills in keys"]}
        >
          Everything else has a sensible answer already, and is there when you want to change it.
        </Feature>
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="going">
          <h2 id="going">Know how every load is going</h2>
          <p className="designer-lead">See what ran, what is late and what failed, without reading logs.</p>
          <Wide
            id="overview" title="Everything that brings data in, on one page" picture="ing-overview" size={[2032, 1456]}
            alt="The Ingestions page: rows brought in, runs that worked and failed, and runs for each day"
          >
            Filter by kind, status or how often it runs, and run several at once. Ask the AI Assistant what failed and why.
          </Wide>
          <Wide
            id="list" title="The last eight runs of each, at a glance" picture="ing-sources" size={[1972, 848]}
            alt="A list of sources with their last runs, how fresh they are and whether they are healthy"
          >
            Open one to see its rows over time, its checks and every run.
          </Wide>
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="own">
        <h2 id="own">Then let it run by itself</h2>
        <Pairs three items={[
          ["On a schedule", "Every hour, every weekday at 8, or whenever you say."],
          ["When something happens", "When a new file arrives, or when another step is done."],
          ["One slice at a time", "Load one day, region or customer, and load again only the day that went wrong."],
          ["The whole history", "Fill in months of past data in one go."],
          ["Where you want it", "Load it into your database, save it as files here or in cloud storage, or pass it straight to the next step."],
          ["Told when it is late", "Say how fresh a table should be, and see it when it isn't."],
        ]} />
      </section>
    </Topic>
  );
}

export function DesignerMonitorsPage() {
  return (
    <Topic
      path="/designer/monitors" heading="Catch bad data before anyone uses it"
      intro="Missing rows, blanks, duplicates, numbers that look odd. Designer suggests checks that fit your data, and runs them every time the data changes."
    >
      <section className="designer-wrap" aria-labelledby="watch">
        <h2 id="watch">Five checks on a new table, in a few clicks</h2>
        <p className="designer-lead">It looks at what is in the table and ticks the checks it recommends. You decide.</p>
        <Walkthrough name="walk-monitors" label="Dagster Designer suggests checks for a table of suppliers. Five are added and appear in the list of monitors." />

        <Feature
          id="kinds" title="A check for nearly anything" picture="mon-kinds" size={[1704, 840]}
          alt="The kinds of check to choose from, such as freshness, row count, uniqueness, accepted values and duplicates"
          points={["Fresh enough, enough rows, not empty", "No blanks, no duplicates, only allowed values", "Matches a pattern, or exists in another table", "Columns that changed", "Numbers that drift away from what is usual", "Your own SQL or Python"]}
        >
          Pick one and say what is normal. Some work that out from past runs.
        </Feature>
        <Feature
          id="stands-out" title="A failed check stands out on the map" picture="mon-map" size={[1120, 660]}
          alt="Customers on the map: green because it was made, with a red mark that says 1 of 5 checks didn't pass"
        >
          A table can be made without a problem and still have bad data in it. The map tells you both: green for made, and a red mark for the check that
          didn't pass. Click it to see which one.
        </Feature>
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="one-page">
          <h2 id="one-page">What needs a look comes first</h2>
          <Wide
            id="overview" title="Every check, and every table nothing checks yet" picture="mon-overview" size={[2032, 1456]}
            alt="The Monitors page: 22 monitors, 20 passed, 1 needs a look, and a list of tables that aren't checked yet"
          >
            Suggest checks for one table or for many at once. Each check keeps its results, so you can see when it started to go wrong.
          </Wide>
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="beyond">
        <h2 id="beyond">Not only for what you build here</h2>
        <Pairs three items={[
          ["Watch a database", "Check tables in Snowflake, Postgres or DuckDB that somebody else fills. Nothing has to move."],
          ["Every time, and on a schedule", "A check runs each time the table is made. Add a schedule to run it in between too."],
          ["Messages where you work", "Slack, Teams or email when a step fails, or when a check on a database you watch does."],
          ["Stop bad data", "A check can keep the steps after it from using a table that didn't pass."],
          ["A page for everyone", "Publish a live page with the state of your data, open to everyone or only to people who sign in."],
          ["Goes with you to Dagster+", "They are Dagster's own asset checks, so its alerts and history work with them."],
        ]} />
      </section>
    </Topic>
  );
}

export function DesignerMapPage() {
  return (
    <Topic
      path="/designer/map" heading="Your whole pipeline, on one map"
      intro="See every step, what feeds it and how it went. Click one to look inside, drag one in to add to it."
    >
      <section className="designer-wrap" aria-labelledby="watch">
        <h2 id="watch">Drag a step onto a table</h2>
        <p className="designer-lead">It opens on your own data, so you see what each change does before you save it.</p>
        <Walkthrough name="walk-map" label="A Transform step is dragged onto the Orders table on the map. Orders are grouped by item, and the result becomes a new step on the map." />
        <Pairs three items={[
          ["On a table", "It comes after that table."],
          ["On a line", "It goes in between the two steps."],
          ["Pull a line", "Drag from the dot on a step, let go anywhere, and pick what comes next."],
        ]} />

        <Wide
          id="step" title="Click a step to see inside it" picture="map-step" size={[2108, 1404]}
          alt="Customers picked on the map, with its rows below and its settings at the right"
        >
          Its rows show under the map, and its settings next to it. Change them right there.
        </Wide>
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="big">
          <h2 id="big">It stays clear when it grows</h2>
          <Wide
            id="whole" title="Groups keep things together" picture="map-whole" size={[1420, 1060]}
            alt="A map with five groups of steps and the lines between them"
          >
            Search it, show one group, or close the groups you don't need now. Tidy up puts everything back in order.
          </Wide>
          <Pairs three items={[
            ["Color it by what you want to know", "How the last run went, what is out of date, what is late, or how the checks did."],
            ["Take it back", "Undo and redo, also for a step you deleted."],
            ["A list instead", "The Catalog shows the same steps as a table you can sort."],
            ["Say it", "Type what you want to add, and AI puts the steps on the map."],
            ["Use it again", "Keep a few steps as your own template, and start the next one from it."],
            ["Bring your own", "Open a Dagster project you already have. Its steps show on the map too."],
          ]} />
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="real">
        <h2 id="real">The map is the code</h2>
        <p className="designer-lead">
          Each step is a normal Dagster asset in normal files, in Git. Change the map and the files change. Change the files and the map follows. So your
          team can work in the editor they like, and nothing is locked in.
        </p>
      </section>
    </Topic>
  );
}

export function DesignerAgentsPage() {
  return (
    <Topic
      path="/designer/agents" heading="AI agents that show their work"
      intro="Draw what it should do, try it on real examples, and see every answer it gave and what it cost. It runs as part of your pipeline, on its schedule."
    >
      <section className="designer-wrap" aria-labelledby="watch">
        <h2 id="watch">Draw your own</h2>
        <p className="designer-lead">Drag in steps and join them. Each one says what it does in plain words.</p>
        <Walkthrough name="walk-agents" label="An agent is drawn in Dagster Designer: it reads reviews, writes an answer, and waits for a person to approve." />

        <Wide
          id="start" title="Or start from one that works" picture="agent-start" size={[2024, 1460]}
          alt="Ready-made agents to start from, such as Build a chat bot, Ask your data and Find the themes in feedback"
        >
          Open one to see how it is put together, and change all of it. You can also bring over a skill or a scheduled task from Claude, ChatGPT or Gemini.
        </Wide>
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="trust">
          <h2 id="trust">Know what it did</h2>
          <Feature
            id="receipt" title="A receipt for every run" picture="agent-receipt" size={[1336, 1412]}
            alt="A receipt: what went in, what the agent answered, and each step with its time and cost"
            points={["What each step was given, and what it said", "How long it took and what it cost", "Say whether the answer was good, and turn it into a test"]}
          >
            No guessing why it said something.
          </Feature>
          <Feature
            id="talk" title="Ask it things" picture="chat" size={[960, 1230]}
            alt="A chat in which an agent names the five best-selling items and draws a chart of them"
            points={["In Designer, Slack or Teams", "It can look in your tables and draw a chart", "It can search your documents, and tell you where the answer came from"]}
          >
            An agent can be a chat bot for your team, with your data and documents behind it.
          </Feature>
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="control">
        <h2 id="control">You stay in charge</h2>
        <Pairs three items={[
          ["A person says yes", "It can wait for a yes before it sends or changes anything, in Designer or in Slack."],
          ["Limits", "Say how much it may spend, and which websites and keys it may use."],
          ["Tests", "Try it on examples with the answers you expect, each time you change it."],
          ["Any AI", "Use the Claude, ChatGPT or other AI app you already pay for, or a key for nearly any model."],
          ["A memory", "It can remember earlier talks, for each person apart."],
          ["Every version kept", "Changes are in Git, so you can see them and go back."],
        ]} />
        <p className="designer-lead" style={{ marginTop: 28 }}>
          Running on Dagster+? You can change, test and follow your agents there from Designer too.
        </p>
      </section>
    </Topic>
  );
}
