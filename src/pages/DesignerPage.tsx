import { useEffect, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Download } from "lucide-react";
import { PageEyebrow } from "../components/PageEyebrow";
import { PageHeroBand } from "../components/PageHeroBand";
import { useCatalog } from "../context/CatalogContext";
import { DESIGNER_DOWNLOAD_URL, DESIGNER_META, DESIGNER_SOURCE_URL } from "../data/designer";

function DownloadButton() {
  return (
    <a href={DESIGNER_DOWNLOAD_URL} target="_blank" rel="noreferrer" className="designer-btn">
      <Download size={18} aria-hidden /> Download the app
    </a>
  );
}

/** One thing the app does: words next to a real screenshot. */
function Feature({ id, title, picture, alt, size, points, children }: {
  id: string;
  title: string;
  picture: string;
  alt: string;
  size: [number, number];
  points?: string[];
  children: ReactNode;
}) {
  return (
    <section className="designer-feature" aria-labelledby={id}>
      <div>
        <h3 id={id}>{title}</h3>
        <p>{children}</p>
        {points && <ul>{points.map((p) => <li key={p}>{p}</li>)}</ul>}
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

const PAIRS: { title: string; text: string }[] = [
  {
    title: "The catalog is in the app",
    text: "Search it, or browse by what you want to do: bring in data, clean it, check it, send it on.",
  },
  {
    title: "Every component has a form",
    text: "The form comes from the component's own schema.json, the same one you see on its page here. You fill in fields; Designer writes the YAML.",
  },
  {
    title: "Templates put them together",
    text: "Templates are ready-made chains of these components. Answer a few questions and the steps are on your map.",
  },
  {
    title: "It keeps up with new releases",
    text: "Designer shows which version of the library your project has and what is new, and can update it for you.",
  },
];

const STEPS: { title: string; text: string }[] = [
  { title: "Start", text: "Open a template, load a spreadsheet, or describe what you want and let AI plan it. You see the plan before anything is added." },
  { title: "Shape it", text: "Add steps on the map and fill in their forms. Look at the data after each one." },
  { title: "Run it", text: "Run it on your own computer, by hand or on a schedule. Add checks and alerts, so you hear about it when something looks wrong." },
  { title: "Publish it", text: "Send the project to Dagster+, where it keeps running when your computer is off." },
];

/** `/designer`: what Dagster Designer is, and why it goes well with this registry. */
export function DesignerPage() {
  const { catalogTotal } = useCatalog();
  useEffect(() => {
    const before = document.title;
    document.title = DESIGNER_META.title;
    // Opened directly, the page already has this title: the other pages then get the site's own.
    return () => { document.title = before === DESIGNER_META.title ? "Eric's Dagster Component Registry" : before; };
  }, []);

  return (
    <div className="designer-page">
      <PageHeroBand>
        <div className="designer-hero">
          <PageEyebrow light>Dagster Designer</PageEyebrow>
          <h1>Build data pipelines and AI agents without writing code</h1>
          <p>
            Dagster Designer is a free app for your computer. Pick steps, fill in short forms, and see your data along the way.
            What you make is a normal Dagster project.
          </p>
          <div className="designer-actions">
            <DownloadButton />
            <a href="#how" className="designer-btn designer-btn--quiet">See how it works</a>
          </div>
          <p className="designer-small">For Mac (Apple Silicon), Windows and Linux. A community project by Eric Thomas, like this registry.</p>
          <figure className="designer-clip">
            <video
              className="designer-shot" src="/designer/build.mp4" poster="/designer/build.webp" width={1664} height={936}
              autoPlay={!window.matchMedia("(prefers-reduced-motion: reduce)").matches} muted loop playsInline controls preload="metadata"
              aria-label="Claude Code on the left is asked for an agent that writes notes about late orders. On the right, its steps appear on Designer's map."
            />
            <figcaption>Claude Code builds an agent in Designer. A real recording, played faster.</figcaption>
          </figure>
        </div>
      </PageHeroBand>

      <div className="designer-band">
        <section className="designer-wrap" aria-labelledby="better-together">
          <PageEyebrow>Better together</PageEyebrow>
          <h2 id="better-together">Made to work with this registry</h2>
          <p className="designer-lead">
            This site has {catalogTotal > 0 ? catalogTotal.toLocaleString() : "all the"} components. Designer lets you use them without writing YAML.
          </p>
          <div className="designer-pairs">
            {PAIRS.map((p) => (
              <div key={p.title}>
                <h3>{p.title}</h3>
                <p>{p.text}</p>
              </div>
            ))}
          </div>
          <p className="callout-help" style={{ margin: "24px 0 0" }}>
            <strong style={{ color: "var(--text)" }}>Already have a Dagster project?</strong> You can open it in Designer too, see it on the
            map and run it. Steps written in plain Python stay as code, which you edit in the app's code editor. Forms and templates work
            best with components, so that is where the two are at their best.
          </p>
        </section>
      </div>

      <div className="designer-wrap">
        <PageEyebrow>What you can do</PageEyebrow>
        <h2>From a spreadsheet to an agent your team uses</h2>
        <p className="designer-lead">The pictures show the real app, with the data of a made-up shop called Copper and Clay.</p>

        <Feature
          id="map" title="See everything on one map" picture="map" size={[1960, 1040]}
          alt="Designer's map of the shop's steps: orders lead to late orders, then to an agent that writes notes, then to a step that asks a person first"
        >
          Every table, step and agent is a box, and lines show what feeds what. Click a box to see its data and change its settings. Colors
          tell you what ran well and what needs a look.
        </Feature>

        <Feature
          id="templates" title="Start from a template" picture="templates" size={[1980, 1390]}
          alt="The Templates page, with subjects such as Messages and support, Tables and reports, and Websites and dashboards"
        >
          There are more than 160, for things like daily reports, customer messages, invoices, news, pictures and websites. Each asks a few
          questions, and you can change every step afterwards. You can also save steps of your own as a template.
        </Feature>

        <Feature
          id="agents" title="Build AI agents you can follow" picture="agent" size={[1940, 1342]}
          alt="An agent called Inbox drawn as connected steps, with its number of runs, what it cost, how long it takes and how many answers were rated good"
          points={[
            "Steps can look things up, pick a specialist, check facts or wait for a person",
            "Every step shows what it answered, how long it took and what it cost",
            "Use an API key, or your own Claude or ChatGPT plan",
          ]}
        >
          An agent is a picture of steps, not one long hidden prompt. Follow the lines and you see how it got to its answer.
        </Feature>

        <Feature
          id="chat" title="Make a chat bot that knows your numbers" picture="chat" size={[960, 1230]}
          alt="A chat with the shop's own bot. Asked for the five best sellers this month, it lists them with their numbers and draws a bar chart"
          points={["It looks in your tables and documents, and says which ones it used", "Turn a good answer into a test with one click"]}
        >
          Ask in your own words and get an answer, a chart or a file. Try it in Designer first, then let your team ask it in Slack.
        </Feature>

        <Feature
          id="knowledge" title="Give agents your own knowledge" picture="knowledge" size={[1888, 1280]}
          alt="A question about swapping a present, typed into a knowledge base of help documents, with the matching passages below it"
        >
          Turn documents and tables into a knowledge base that agents search before they answer. You can look inside it, and test whether it
          finds the right things.
        </Feature>

        <Feature
          id="trust" title="Know what an agent did, and stay in charge" picture="receipt" size={[1332, 1358]}
          alt="The receipt of one run of an agent, with what it was given, what it did and what it answered"
          points={[
            "Receipts keep what each run was given, did and answered",
            "Tests show whether an agent still does its job after a change",
            "Approvals wait for a person to say yes, in Designer or in Slack",
          ]}
        >
          Agents make mistakes. Designer helps you notice them, and keeps people in the loop where it matters.
        </Feature>

        <Feature
          id="today" title="Start the day with one page" picture="today" size={[1940, 1390]}
          alt="The Today page: runs, checks and what agents cost, then what each agent finished in the last day and what it answered"
        >
          Today shows what ran, what is late, what your agents answered and what they cost. If something waits for your yes, it is here too.
        </Feature>

        <Feature
          id="mcp" title="Use it from Claude and other AI apps" picture="ai-apps" size={[1336, 1136]}
          alt="Designer's settings for using it from other AI apps, with a Connect button for each app"
        >
          Connect Claude, Codex, VS Code with GitHub Copilot and others through MCP, a common way for AI apps to use tools. Then ask in
          your own words: build a pipeline, find out why a run failed, or look something up in your knowledge base.
        </Feature>

        <Feature
          id="publish" title="Publish to Dagster+ when you are ready" picture="publish" size={[984, 976]}
          alt="The Publish to Dagster+ window, with what won't work there yet and a choice between GitHub and straight from this computer"
        >
          Go through GitHub, so that every save updates it and you keep a history, or send it straight from your computer for a quick try.
          Designer first tells you what only works on this computer, and which keys are missing. You need a Dagster+ account.
        </Feature>
      </div>

      <div className="designer-band" id="how">
        <section className="designer-wrap" aria-labelledby="how-title">
          <PageEyebrow>How it works</PageEyebrow>
          <h2 id="how-title">Four steps, in your own time</h2>
          <ol className="designer-steps">
            {STEPS.map((s) => (
              <li key={s.title}>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </section>
      </div>

      <section className="designer-wrap" aria-labelledby="good-to-know">
        <h2 id="good-to-know">Good to know</h2>
        <dl className="designer-facts">
          <div>
            <dt>Your work stays yours</dt>
            <dd>Designer saves a normal Dagster project: YAML and Python in a folder. It runs without Designer.</dd>
          </div>
          <div>
            <dt>Your computer will ask if you trust it</dt>
            <dd>
              The installers aren't signed yet. On a Mac, open the app once, then choose Open Anyway under System Settings, Privacy &amp;
              Security. On Windows, choose More info, then Run anyway.
            </dd>
          </div>
          <div>
            <dt>AI is optional</dt>
            <dd>You can build with forms alone. AI steps need a model to talk to, and your AI provider may charge for that.</dd>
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
