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

/** The picture at the top: pieces of the real app, in front of its map. */
function Showpiece() {
  const cards = [
    { at: "chart", title: "Ask your numbers, get a chart", w: 800, h: 505, alt: "Bar chart of the five best sellers in December, which the shop's chat bot drew" },
    { at: "try", title: "Your agent, tested before you use it", w: 920, h: 267, alt: "The agent Late presents worked on an example, with the two notes it wrote" },
    { at: "receipt", title: "What every step did, and what it cost", w: 1000, h: 379, alt: "Four steps of an agent, each with its time and a cost of less than a tenth of a cent" },
  ];
  return (
    <div className="designer-show">
      <img className="designer-show-map" src="/designer/hero-map.webp" width={2000} height={1164} alt="Designer's map of a small shop, with its orders, help documents, sales and AI agents connected by lines" />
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
          <h1>Say what you need. Watch AI build it.</h1>
          <p>
            Dagster Designer turns a sentence into a working data pipeline or AI agent. It draws every step on a map, so you can see what it
            does, check it and change it. No code needed.
          </p>
          <div className="designer-actions">
            <DownloadButton />
            <a href="#watch" className="designer-btn designer-btn--quiet">Watch it build one</a>
          </div>
          <p className="designer-small">Free, for Mac (Apple Silicon), Windows and Linux. A community project by Eric Thomas, like this registry.</p>
          <Showpiece />
        </div>
      </PageHeroBand>

      <div className="designer-band" id="watch">
        <section className="designer-wrap" aria-labelledby="watch-title">
          <h2 id="watch-title" className="designer-big">One sentence in. A tested agent out.</h2>
          <p className="designer-lead">
            Claude was asked for an agent that finds late orders and writes each customer a kind note. It looked at the shop's data, added
            the steps and tried them out.
          </p>
          <figure className="designer-clip">
            <video
              className="designer-shot" src="/designer/build.mp4" poster="/designer/build.webp" width={1664} height={936}
              autoPlay={!window.matchMedia("(prefers-reduced-motion: reduce)").matches} muted loop playsInline controls preload="metadata"
              aria-label="Claude Code on the left is asked for an agent that writes notes about late orders. On the right, its steps appear on Designer's map."
            />
            <figcaption>A real recording, played faster. The shop, Copper and Clay, is made up.</figcaption>
          </figure>
          <dl className="designer-numbers">
            <div><dt>83 seconds</dt><dd>from the question to a tested agent, in this recording</dd></div>
            <div><dt>{catalogTotal > 0 ? catalogTotal.toLocaleString() : "Hundreds of"}</dt><dd>ready-made components it can build with</dd></div>
            <div><dt>160+</dt><dd>templates, if you would rather start from one</dd></div>
          </dl>
        </section>
      </div>

      <div className="designer-wrap">
        <h2 className="designer-big">Hand over the work that eats your morning</h2>

        <Feature
          id="inbox" title="Your inbox, sorted before you open it" picture="agent" size={[1940, 1342]}
          alt="An agent called Inbox drawn as connected steps, with its number of runs, what it cost, how long it takes and how many answers were rated good"
        >
          One agent sends each message to the right specialist, checks the facts against your documents and orders, and drafts a reply. Then
          it tells you which ones can't wait. In our made-up shop, a run takes about half a minute and costs a tenth of a cent.
        </Feature>

        <Feature
          id="chat" title="Ask your numbers anything" picture="chat" size={[960, 1230]}
          alt="A chat with the shop's own bot. Asked for the five best sellers this month, it lists them with their numbers and draws a bar chart"
        >
          “Which five items sold best this month?” Your own chat bot looks in your tables and documents, answers in plain words and draws the
          chart. Your team can ask it in Slack.
        </Feature>

        <Feature
          id="today" title="Know how things stand by your first coffee" picture="today" size={[1940, 1390]}
          alt="The Today page: runs, checks and what agents cost, then what each agent finished in the last day and what it answered"
        >
          Reports, reminders and newsletters run on a schedule. One page tells you what ran, what was found, what it cost, and what is
          waiting for your yes.
        </Feature>
      </div>

      <div className="designer-band">
        <div className="designer-wrap">
          <h2 className="designer-big">AI you can check, not just trust</h2>
          <p className="designer-lead">Agents make mistakes. Designer shows you how they got to an answer, so you can catch them.</p>
          <Feature
            id="trust" title="A receipt for everything it does" picture="receipt" size={[1332, 1358]}
            alt="The receipt of one run of an agent, with what it was given, what it did and what it answered"
            points={[
              "See what each step was given, what it said and what it cost",
              "Turn a good answer into a test, and run the tests after every change",
              "Have it wait for a person's yes, in Designer or in Slack",
              "Rate its answers, and see how often it gets them right",
            ]}
          >
            Open any run and follow it step by step, like a till receipt.
          </Feature>
        </div>
      </div>

      <div className="designer-wrap">
        <h2 className="designer-big">Delete Designer tomorrow. Your work still runs.</h2>
        <p className="designer-lead">
          What you make is a normal Dagster project: YAML and Python in a folder, built from the components on this site. It's yours.
        </p>

        <Feature
          id="blocks" title={`${catalogTotal > 0 ? catalogTotal.toLocaleString() : "All the"} building blocks, no YAML`} picture="map" size={[1960, 1040]}
          alt="Designer's map of the shop's steps: orders lead to late orders, then to an agent that writes notes, then to a step that asks a person first"
        >
          Every component in this registry gets a form, made from its own schema. Pick one, fill in the blanks, and look at your data after
          each step. Already have a Dagster project? Open it and see it on the map.
        </Feature>

        <Feature
          id="mcp" title="Bring the AI you already use" picture="ai-apps" size={[1336, 1136]}
          alt="Designer's settings for using it from other AI apps, with a Connect button for each app"
        >
          Connect Claude, Codex, VS Code with GitHub Copilot and others, and build from there. Agents can run on an API key,
          or on your own Claude or ChatGPT plan.
        </Feature>

        <Feature
          id="publish" title="Runs while your laptop is closed" picture="publish" size={[984, 976]}
          alt="The Publish to Dagster+ window, with what won't work there yet and a choice between GitHub and straight from this computer"
        >
          Publish to Dagster+ when you are ready, through GitHub or straight from your computer. Designer first looks for
          things that won't work there, so you can fix them before they run. You need a Dagster+ account.
        </Feature>
      </div>

      <section className="designer-wrap" aria-labelledby="good-to-know">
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
