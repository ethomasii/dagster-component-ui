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
        <section className="designer-wrap" aria-labelledby="connections">
          <h2 id="connections">Connect once, use it everywhere</h2>
          <p className="designer-lead">
            A connection is one account or database, set up in one place. Every load, check, agent and report that needs it uses that one. Change the password
            once, and all of them have it.
          </p>
          <Wide
            id="shared" title="See what each connection is used for" picture="connections" size={[2092, 1085]}
            alt="The Connections page: DuckDB with the buttons Watch its tables, Use in a step, Use in an agent and Test, and Slack with what uses it"
          >
            Test it, watch its tables, or start a new step from it. Agents get their tools from here too, and you say which tables they may read.
          </Wide>
          <Pairs three items={[
            ["More than 400 to choose from", "Snowflake, Postgres, BigQuery, S3, Slack, Salesforce and many more."],
            ["Keys stay out of the code", "A connection names its key. The key itself is kept apart, and never goes into Git."],
            ["A different one in production", "The same steps can use a test database on your computer and the real one on Dagster+."],
            ["Take it from Dagster+", "Keys your company already has there can be copied to your computer, so you can try things before you publish."],
            ["Use it in the next project", "Copy a connection from another project, with one click."],
            ["It's a Dagster resource", "The standard way in Dagster to share a connection. Code your team writes can use the same one."],
          ]} />
        </section>
      </div>

      <div>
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

        <section aria-labelledby="preview" style={{ marginTop: 64 }}>
          <h2 id="preview">Look at the data, right under the map</h2>
          <p className="designer-lead">
            Click any step and its rows open below it. No query to write, no other tool to open. Turn on Profile, and it tells you what is really in each column.
          </p>
          <Walkthrough name="walk-preview" label="The Customers step is clicked on the map. Its rows open below, then statistics for each column, then a full profile with charts." />
          <Pairs three items={[
            ["Before and after", "Switch between what went into a step and what came out of it."],
            ["Blanks stand out", "A bar on each column shows how full it is, and how many are missing."],
            ["A profile of every column", "Different values, blanks, lowest, highest and average, how the numbers are spread, and the most common values."],
            ["As many rows as you need", "From a quick look at 100 up to 10,000."],
            ["Clean it there and then", "Press Transform to fix what you found, and keep it as a new step."],
            ["Find trouble early", "Duplicates, odd spellings and impossible numbers show here, before they reach a report."],
          ]} />
        </section>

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
      path="/designer/agents" heading="AI agents you can put in charge of real work"
      intro="Because you can see what they do, say what they may do, test them, and stop them. They run as part of your pipeline, on your data and on its schedule."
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
        <section className="designer-wrap" aria-labelledby="control">
          <h2 id="control">You stay in charge</h2>
          <p className="designer-lead">Instructions are requests, and an AI can ignore a request. These are limits: the run checks them itself, whatever the AI says.</p>
          <Walkthrough name="walk-govern" label="The page of an agent: its runs and cost, what it may do and spend, when it sends a message, its tests, and its earlier versions." />
          <Feature
            id="limits" title="Say what it may do" picture="agent-limits" size={[1954, 972]}
            alt="What the Inbox agent is allowed to do: a person has to approve, at most 50 cents a run, at most 20 questions to an AI, which websites and keys it may use"
            points={["The most one run may spend, in dollars", "How often it may ask an AI, and for how long", "Which websites it can reach, and which keys it can read", "Which tables it can look in, and whether it can change anything", "What happens at a limit: the run stops and says why"]}
          >
            All of it on one page, in plain words.
          </Feature>
          <Pairs three items={[
            ["A person says yes", "It can stop and wait for a yes before it sends or changes anything. Answer in Designer, Slack or Teams."],
            ["It tells you when it goes wrong", "A message in Slack, Teams or email when it fails, costs more than twice the usual, or its answers get worse."],
            ["A plan B", "If one AI is down, it can try again or go on with another."],
          ]} />
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="trust">
        <h2 id="trust">Know what it did, and why</h2>
        <Wide
          id="health" title="How each agent is doing" picture="agent-overview" size={[1954, 1731]}
          alt="The Inbox agent's overview: how it works as a picture, what it said last, and a list of its runs"
        >
          How often it ran, what it cost, and how many of its answers people thought were good.
        </Wide>
        <Feature
          id="receipt" title="A receipt for every run" picture="agent-receipt" size={[1336, 1412]}
          alt="A receipt: what went in, what the agent answered, and each step with its time and cost"
          points={["What each step was given, and what it said", "How long it took and what it cost", "Say whether the answer was good, and turn it into a test", "Kept in your own database if you like, for when somebody asks later"]}
        >
          No guessing why it said something.
        </Feature>
        <Feature
          id="cost" title="Know where the money goes" picture="agent-cost" size={[1954, 1197]}
          alt="Time and cost for each step of the Inbox agent"
        >
          Cost and time for each run and for each step, so you can see which step is worth a cheaper AI.
        </Feature>
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="better">
          <h2 id="better">Make it better without breaking it</h2>
          <p className="designer-lead">Small changes to an agent can have big effects. Find out before your customers do.</p>
          <Feature
            id="tests" title="Test it like you test anything else" picture="agent-tests" size={[1954, 557]}
            alt="A test of the Shop helper agent: a question about swapping a teapot, passed in 27 seconds"
            points={["Write examples and say what a good answer does, or have some suggested", "While testing it only looks. It says what it would have changed", "The tests go along to Dagster+ as checks"]}
          >
            After a change, one click shows whether it still does its job.
          </Feature>
          <Feature
            id="history" title="Go back to the one that worked" picture="agent-history" size={[1954, 470]}
            alt="The history of the Inbox agent: two versions, how each one did, and a button to go back"
          >
            Every change is kept in Git, with how the agent did after it.
          </Feature>
          <Pairs three items={[
            ["Compare before you switch", "Put the same questions to another AI, or to an earlier version, and see both answers side by side."],
            ["Suggestions from its own runs", "It reads the runs and ratings, and suggests what to change. You decide, and try it first."],
            ["Ratings count", "A thumbs up or down, in Designer or as a reaction in Slack, shows in its score."],
          ]} />
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="more">
        <h2 id="more">Give it a real job</h2>
        <Feature
          id="talk" title="Ask it things" picture="chat" size={[960, 1230]}
          alt="A chat in which an agent names the five best-selling items and draws a chart of them"
          points={["In Designer, Slack or Teams", "It can look in your tables and draw a chart", "It can search your documents, and tell you where the answer came from", "It can remember people, each of them apart"]}
        >
          An agent can be a chat bot for your team, with your data and documents behind it.
        </Feature>
        <Pairs three items={[
          ["Starts when your data does", "On a schedule, when new rows come in, when a file arrives, or when somebody asks."],
          ["Works on your tables", "It reads what the steps before it made, and the steps after it use its answer."],
          ["Agents that ask each other", "One can ask a specialist. Each has its own receipt and its own limits."],
          ["Looks after your pipelines", "It can explain a failed run, suggest a fix and open a pull request for you to approve."],
          ["Any AI", "Claude, ChatGPT, Gemini, Grok, one that runs on your own computer, or the AI app you already pay for."],
          ["From the tools you use", "Ask Claude, Codex or VS Code to build or run your agents. They can connect to Designer."],
        ]} />
        <p className="designer-lead" style={{ marginTop: 28 }}>
          Nothing about them is special to Designer. Runs, costs and checks are kept in Dagster, so they are there on Dagster+ too.{" "}
          <Link to="/designer/dagster-plus">Change an agent that is already live</Link>.
        </p>
      </section>
    </Topic>
  );
}

/** What the import window lists (Project, Import from…), with what to export. Each has its own migration skill in the component library. */
const MOVES_FROM: [string, string][] = [
  ["Airflow", "The folder with your DAGs. Airflow 2.2 and later, and 3."],
  ["Azure Data Factory", "The factory's Git folder, or its ARM template export."],
  ["Synapse pipelines", "The workspace's Git folder, or its template file."],
  ["Fabric Data Factory", "The workspace's Git folder."],
  ["SSIS", "The project folder, an .ispac file or a single .dtsx."],
  ["Alteryx", "A workflow (.yxmd), a package (.yxzp) or a folder of them."],
  ["Control-M", "Job definitions as JSON, or the XML export."],
  ["RunMyJobs", "A CAR export."],
  ["SnapLogic", "Pipeline exports (.slp), and the task list if you have it."],
  ["StreamSets", "Pipeline JSON, or Control Hub's .zip export."],
  ["dbt Cloud", "Your jobs as JSON from its Admin API, next to your dbt project."],
];

export function DesignerMigratePage() {
  return (
    <Topic
      path="/designer/migrate" heading="Bring your pipelines with you"
      intro="You don't have to start over. Export your jobs from the old tool, pick the file, and get a Dagster project you can open, change and test."
      small="Moving uses Claude Code, which needs its own account. Its maker may charge for that."
    >
      <section className="designer-wrap" aria-labelledby="airflow">
        <h2 id="airflow">Coming from Airflow? See your data, not only your tasks</h2>
        <Wide
          id="two-dags" title="Two DAGs, now on one map" picture="moved-airflow" size={[2126, 730]}
          alt="A moved Airflow project on Designer's map: orders and customers become orders with customers, then sales by product and by city, and a best sellers report"
        >
          A nightly DAG, and a weekly report that waited for it. All eight tasks came over, with their schedules and retries, and the check
          that stops bad data. The DAGs are made up; the totals match the ones we worked out beforehand.
        </Wide>
      </section>

      <section className="designer-wrap" aria-labelledby="watch">
        <h2 id="watch">Watch an Alteryx workflow move</h2>
        <p className="designer-lead">
          One of Alteryx's own weekly challenges: find the nearest warehouse for every store, and add up the miles. It took about three
          minutes, and all ten totals match the answer saved in the Alteryx file.
        </p>
        <Walkthrough name="walk-migrate" label="An Alteryx workflow is imported into Dagster Designer, appears on the map as steps, and gives the same ten totals." note="The workflow is one of Alteryx's public weekly challenges." />
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="steps">
          <h2 id="steps">Three steps, and your old tool stays as it is</h2>
          <Pairs three items={[
            ["1. Pick the file", "Say which tool it comes from and choose what you exported. Designer works on a copy."],
            ["2. Claude Code rewrites it", "It follows a guide made for that tool, and uses components from this site. Our small samples took two to eleven minutes each."],
            ["3. Open it", "The new project opens on the map, with a list of what still needs you."],
          ]} />
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="comes">
        <h2 id="comes">What comes over, and what needs you</h2>
        <Pairs three items={[
          ["Your steps, in order", "With the names they had, so you can find your way."],
          ["Your schedules", "They arrive turned off, so nothing runs twice while both tools are there."],
          ["Tests", "Written along with the steps, and run before you get the project."],
          ["Keys and passwords: you", "They are never in an export. You get a list of what to fill in."],
          ["What has no match: you decide", "Some parts can't be moved, or work differently. They are listed for you, with the reason."],
          ["The last check: you", "Run both for a while and compare the results before you turn the old one off."],
        ]} />
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="tools">
          <h2 id="tools">Eleven tools, and what to export</h2>
          <Pairs three items={MOVES_FROM} />
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="after">
        <h2 id="after">You'll feel at home</h2>
        <Pairs three items={[
          ["Still boxes and lines", "Click a step to see its rows, and change it with your data in front of you."],
          ["Every change is kept", "Each step is a file in Git, so a change can be reviewed, compared and undone."],
          ["It's yours", "What you get is a normal Dagster project. It runs with or without Designer."],
        ]} />
      </section>
    </Topic>
  );
}

export function DesignerDbtPage() {
  return (
    <Topic
      path="/designer/dbt" heading="Your dbt models, and everything around them"
      intro="dbt knows your models. Designer also knows what loads the data and who uses the result, so you see the whole way on one screen and run it as one."
    >
      <section className="designer-wrap" aria-labelledby="watch">
        <h2 id="watch">Half a minute with two dbt projects</h2>
        <Walkthrough name="walk-dbt" label="Two dbt projects in Dagster Designer: the models of one, how they connect, one model with its tests and rows, and all of it on the map." />

        <Wide
          id="whole-way" title="From the load to the dashboard" picture="dbt-lineage" size={[2000, 650]}
          alt="Lineage of a dbt project: three loads fill its source tables, which feed staging models, order totals and best customers, and then a weekly report, a dashboard and a model in another dbt project"
        >
          Your models are in the middle. On the left is what fills their tables, on the right who reads them, also when that is another
          dbt project. Something wrong with a number? Follow the line back.
        </Wide>
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="bring">
          <h2 id="bring">Bring your project as it is</h2>
          <Pairs three items={[
            ["From dbt Cloud", "Connect with an API key, or pick the files you exported. Its jobs and schedules come along."],
            ["From Git", "Give the address of the repository. Your models, tests and docs stay where they are."],
            ["A new one", "Start empty, on the database you already use."],
          ]} />
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="work">
        <h2 id="work">Made for people who live in dbt</h2>
        <Feature
          id="steps" title="Write a model without writing SQL" picture="dbt-steps" size={[2060, 1035]}
          alt="A dbt model opened as five steps: keep some rows, totals for each city, a new column, a rank and a sort, next to the rows they give"
          points={["Filter, group, join, rank and more, with your real rows next to it", "Saved as plain dbt SQL anyone can read", "Open it again later and carry on with the steps"]}
        >
          Start from any model and pick what should happen to it. Prefer SQL? Write it here too.
        </Feature>
        <Feature
          id="projects" title="Several projects, side by side" picture="dbt-projects" size={[2060, 1470]}
          alt="Two dbt projects as cards, marketing and shop, and the shop's seven models with their tests and last run"
          points={["A card for each, with how its last run went", "Models one project takes from another are connected", "All of them on one map"]}
        >
          Most teams have more than one. Pick a card and you see that project's models, tests and docs.
        </Feature>
        <Feature
          id="model" title="One model, all you want to know" picture="dbt-model" size={[878, 1260]}
          alt="The best customers model: what it is, its two tests, what it is made from and who uses it"
          points={["Its rows, without opening another tool", "Where each column comes from", "What changed since the last commit"]}
        >
          Click a model to see what it is, how it went, what it is made from and who would notice if it broke.
        </Feature>
        <Feature
          id="tests" title="Tests you can read" picture="dbt-tests" size={[2060, 1120]}
          alt="Twelve passed tests written as sentences, such as: order id never appears twice"
        >
          "order_id never appears twice" says more than "unique". Add one with a few clicks. They are ordinary dbt tests in your own files.
        </Feature>
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="run">
          <h2 id="run">Run less, and at the right moment</h2>
          <Pairs three items={[
            ["Only what changed", "One button runs the models you changed since your last commit."],
            ["When the data is in", "Start your models after a load has finished, and not at an hour you hope is late enough."],
            ["A set you picked", "Save a selection of models under a name, and run it by hand or on a schedule."],
            ["Is the source still fresh?", "Check how old the data is before you build on it."],
            ["Your own steps next to it", "A Python step, a report or an email can follow a model."],
            ["Changes go to Git", "Commit from the same page. If the dbt project has a repository of its own, your change goes there as a pull request."],
          ]} />
        </section>
      </div>
    </Topic>
  );
}

export function DesignerAppsPage() {
  return (
    <Topic
      path="/designer/apps" heading="Give people something they'll want to open"
      intro="Dashboards, workbooks, small apps, blogs, slides and emails. Your pipeline makes them from your data, in your company's look, and makes them again when the data changes."
    >
      <section className="designer-wrap" aria-labelledby="watch">
        <h2 id="watch">From a table to a site people can use</h2>
        <p className="designer-lead">One template makes all three pages: what changed, a dashboard, and every row. It works without AI.</p>
        <Walkthrough
          name="walk-apps" label="A report site is started from a template in Dagster Designer. Its summary, dashboard and workbook are opened, filtered with a click, and given a new formula column."
          note="The shop, Copper and Clay, is made up, and its dashboard has a few more charts than the template starts with."
        />
      </section>

      <section className="designer-wrap" aria-labelledby="made">
        <h2 id="made">Ready-made, and yours to change</h2>
        <Wide
          id="dashboard" title="A dashboard that answers when you click it" picture="apps-dashboard" size={[2000, 1709]}
          alt="A dashboard for Copper and Clay: four big numbers, sales each week, where people buy, best sellers, and which kinds of products go to which city"
        >
          Click a slice, and every other chart follows. Filter by date or by city, move things around, and send a link to exactly what you see. There are
          about 40 kinds of chart, from plain bars to flows, heatmaps and maps.
        </Wide>
        <Feature
          id="workbook" title="A spreadsheet nobody can break" picture="apps-workbook" size={[1600, 1099]}
          alt="The workbook page with every order: a chart, a table, and a window where a formula column called Big order is added and tried on a few rows"
          points={["Sort, filter, group and make pivot tables", "A chart above the rows", "Copy a link to your view, or download the rows"]}
        >
          Every row, online. People add their own formulas and columns, and your data stays as it was.
        </Feature>
        <Feature
          id="form" title="A small app: people choose, and get their rows" picture="apps-form" size={[807, 762]}
          alt="The window Share orders as an app: a title, what it's for, and three things people can choose, a date range, a status and an item"
          points={["Dates, lists and search, picked from your table", "Your pipeline runs for each person who asks", "You say who can open it"]}
        >
          If you know Alteryx's analytic apps, this is that idea on a web page. Your colleagues need no software and no training. They download what they
          asked for and open it in Excel.
        </Feature>
        <Feature
          id="blog" title="A blog that writes itself every week" picture="apps-blog" size={[1400, 1004]}
          alt="A blog called From the workshop with a new post every Friday, each with a date, a title, a short text and its subjects"
        >
          AI reads what is new about your subject and writes one post, with its sources. Older posts stay, and readers can follow along with RSS.
        </Feature>
        <Pairs three items={[
          ["A map of your places", "Shops, projects or addresses, with a list next to it."],
          ["A page for an event or a product", "Write a few notes. AI makes the headline, the questions and answers, and the button."],
          ["A page to search", "Every row becomes a card people can search and filter."],
        ]} />
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="look">
          <h2 id="look">Set your look once. Everything follows.</h2>
          <p className="designer-lead">Your colors, logo and font go into every chart, slide, page, email, Word file, Excel file and PDF.</p>
          <Wide
            id="two" title="One report, two companies" picture="branding-two" size={[2000, 1233]}
            alt="The same December report for two made-up companies. Copper and Clay in terracotta with a serif font, Harbor and Pine in teal with a plain one: a title slide, a web page, a slide with a chart and an email each"
          >
            The steps and the numbers are the same. Each company picked its colors, its logo and its font, and ran the same project.
          </Wide>
          <Feature
            id="slides" title="Describe the slides you want" picture="branding-slides" size={[1164, 842]}
            alt="Eight slides drawn for Copper and Clay: an opening slide with a landscape, a new part, three big numbers, a chart, a table, a few points, a quote and a closing slide"
            points={["See every slide before you keep it", "Your pipeline fills them with real numbers on each run", "You keep an ordinary PowerPoint file"]}
          >
            Say "calm, lots of empty space, big numbers", and AI draws a set in your colors.
          </Feature>
          <Pairs three items={[
            ["Use the templates you have", "Your company's PowerPoint, Word and Excel files, and your letterhead for PDFs."],
            ["From Notion or Google Drive", "Paste a link to where your files are and pick what you need. When one changes there, your project gets the new one."],
            ["One look for the whole team", "Keep it in a Git repository that every project uses, or pick another for your own projects."],
          ]} />
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="out">
        <h2 id="out">Out the door, on time</h2>
        <Pairs three items={[
          ["On a schedule", "Every Monday at 8, or as soon as new data is in."],
          ["Checked first", "Checks on your data run before the report goes out, and a person can have the last word."],
          ["Online", "Put pages on Vercel, Netlify, Cloudflare, AWS, Azure or Google Cloud, with your own account there. Small apps run your pipeline on Dagster+."],
        ]} />
      </section>
    </Topic>
  );
}

export function DesignerPlusPage() {
  return (
    <Topic
      path="/designer/dagster-plus" heading="Fix what's live, without holding your breath"
      intro="Sign in to your Dagster+ organization and see what runs there. Change it, try it on your own computer, and send it back when you are sure."
      small="Dagster+ is the hosted version of Dagster, made by Dagster Labs. Designer also works without it."
    >
      <section className="designer-wrap" aria-labelledby="see">
        <h2 id="see">Open what you already have</h2>
        <p className="designer-lead">Sign in with your browser and pick a deployment. It doesn't have to be made with Designer.</p>
        <Wide
          id="live" title="Your live pipelines, with the same buttons" picture="plus-pipeline" size={[2280, 812]}
          alt="A pipeline that runs on Dagster+, on the map: a file with orders and a file with contacts become one table and an Excel file. One step is open, with its settings and a Run button"
        >
          See your pipelines on the map, with every load, check, schedule and run, and how each of them is doing.
        </Wide>
      </section>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="change">
          <h2 id="change">Change it, try it, send it back</h2>
          <Pairs three items={[
            ["1. Edit or add", "Change a step, a schedule or a check the same way as on your computer, or add a new one."],
            ["2. Try it here", "Run it on your own computer first, with the keys copied from Dagster+. What is live stays as it is."],
            ["3. Send it", "It becomes a pull request. Dagster+ can build a separate copy to try. It goes live when your team merges it."],
          ]} />
          <Feature
            id="sandbox" title="A safe place to try things" picture="plus-sandbox" size={[852, 546]}
            alt="The Designer sandbox menu: copy keys from Dagster+, make a pull request from a component, or publish directly"
            points={["Dagster on your computer, next to what is live", "Copy the keys you need with one click. They are stored apart from the code", "They are the real keys, so what you run uses your real databases. Designer says so"]}
          >
            Nothing you do here changes Dagster+ until you publish it.
          </Feature>
          <Feature
            id="ready" title="Know what won't work, before you publish" picture="plus-publish" size={[1000, 1085]}
            alt="The Publish to Dagster+ window lists ten things that won't work there yet, each with what to do about it"
            points={["Files that are only on your computer", "Keys that Dagster+ doesn't have yet", "Results that would be gone after a run", "Each with what to do about it"]}
          >
            Some things work on a laptop and not in the cloud. Designer looks for them and tells you first.
          </Feature>
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="ways">
        <h2 id="ways">Your way of working stays yours</h2>
        <Pairs three items={[
          ["Through GitHub", "Publish once, and every save after that updates Dagster+."],
          ["Or straight from your computer", "No repository needed. Good for a quick try."],
          ["Reviewed like any code", "Your team sees the lines that changed, and the tests you have on GitHub run on them."],
          ["Drafts", "Keep a few changes waiting, and send them when they are ready."],
          ["Take it back", "Every change that went through GitHub can be undone there, like any other."],
          ["Nothing of ours to install there", "It runs as a normal Dagster project, with components from this site."],
        ]} />
      </section>
    </Topic>
  );
}
