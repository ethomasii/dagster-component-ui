// Where to get an account / API key for the services the DCC agent's pipelines use. Curated so the
// widget never shows a made-up link: the agent names the service, we look the URL up here, and fall back
// to the agent's own https URL only for services not listed.

export type AccountNeeded = {
  service: string;
  why?: string;
  env_var?: string;
  signup_url?: string;
  free_tier?: boolean;
};

const LINKS: Array<[RegExp, string, string]> = [
  // [match on the service name, display name, URL]
  [/tavily/i, "Tavily", "https://app.tavily.com"],
  [/anthropic|claude/i, "Anthropic (Claude API)", "https://console.anthropic.com"],
  [/openai|gpt/i, "OpenAI", "https://platform.openai.com/signup"],
  [/gemini|google ai studio/i, "Google AI Studio (Gemini)", "https://aistudio.google.com/apikey"],
  [/perplexity/i, "Perplexity API", "https://www.perplexity.ai/settings/api"],
  [/exa\b/i, "Exa", "https://dashboard.exa.ai"],
  [/firecrawl/i, "Firecrawl", "https://www.firecrawl.dev/app"],
  [/github/i, "GitHub", "https://github.com/signup"],
  [/vercel/i, "Vercel", "https://vercel.com/signup"],
  [/netlify/i, "Netlify", "https://app.netlify.com/signup"],
  [/formspree/i, "Formspree (form endpoint)", "https://formspree.io/register"],
  [/\btally\b/i, "Tally (forms)", "https://tally.so/signup"],
  [/dagster/i, "Dagster+", "https://dagster.cloud/signup"],
  [/alpaca/i, "Alpaca (paper trading is free)", "https://app.alpaca.markets/signup"],
  [/alpha ?vantage/i, "Alpha Vantage", "https://www.alphavantage.co/support/#api-key"],
  [/slack/i, "Slack app", "https://api.slack.com/apps"],
  [/teams|entra|azure ad/i, "Microsoft Teams (Entra app registration)", "https://entra.microsoft.com"],
  [/discord/i, "Discord developer portal", "https://discord.com/developers/applications"],
  [/notion/i, "Notion integration", "https://www.notion.so/my-integrations"],
  [/linear/i, "Linear API key", "https://linear.app/settings/api"],
  [/supabase/i, "Supabase", "https://supabase.com/dashboard"],
  [/mongo/i, "MongoDB Atlas", "https://www.mongodb.com/cloud/atlas/register"],
  [/pinecone/i, "Pinecone", "https://app.pinecone.io"],
  [/snowflake/i, "Snowflake", "https://signup.snowflake.com"],
  [/sentry/i, "Sentry", "https://sentry.io/signup/"],
  [/context7/i, "Context7", "https://context7.com"],
  [/resend/i, "Resend", "https://resend.com/signup"],
  [/twilio/i, "Twilio", "https://www.twilio.com/try-twilio"],
  [/sendgrid/i, "SendGrid", "https://signup.sendgrid.com"],
  [/hubspot/i, "HubSpot developer account", "https://developers.hubspot.com"],
  [/salesforce/i, "Salesforce developer edition", "https://developer.salesforce.com/signup"],
  [/cloudflare/i, "Cloudflare", "https://dash.cloudflare.com/sign-up"],
  [/aws|amazon|s3\b/i, "AWS", "https://portal.aws.amazon.com/billing/signup"],
  [/gcp|google cloud|bigquery|gcs\b/i, "Google Cloud", "https://console.cloud.google.com/freetrial"],
  [/azure/i, "Azure", "https://azure.microsoft.com/free"],
  [/linkedin/i, "LinkedIn developer app", "https://www.linkedin.com/developers/apps"],
  [/\bx\b|twitter/i, "X developer account", "https://developer.x.com"],
];

export function signupLink(a: AccountNeeded): { name: string; url?: string } {
  for (const [re, name, url] of LINKS) {
    if (re.test(a.service)) return { name, url };
  }
  const url = a.signup_url && /^https:\/\/[^\s"'<>]+$/.test(a.signup_url) ? a.signup_url : undefined;
  return { name: a.service, url };
}

/** One-time setup for services that need more than an API key. Copied from the components' own READMEs
 *  (slack_agent_request_sensor, teams_run_request_sensor) so it never drifts into guesswork. */
const SETUP: Array<[RegExp, string[]]> = [
  [
    /slack/i,
    [
      "Create an app at api.slack.com/apps (From scratch), or reuse one already in your workspace.",
      "OAuth & Permissions → Bot Token Scopes: `chat:write`. For a bot that listens in a channel, also `channels:history` (`groups:history` for a private channel), `reactions:write` and `users:read.email`.",
      "Leave Event Subscriptions off: the sensor polls the channel, so no public URL or Socket Mode is needed.",
      "Install the app to your workspace (reinstall whenever you add a scope) and copy the Bot User OAuth Token (xoxb-…).",
      "Invite the bot to each channel: `/invite @your-bot`. It can only read channels it's a member of, even public ones.",
      "Set `SLACK_BOT_TOKEN` locally (export or .env) and in Dagster+ under Deployment → Environment variables.",
    ],
  ],
  [
    /teams|entra|azure ad/i,
    [
      "Entra ID → App registrations → New registration.",
      "API permissions (delegated): `ChannelMessage.Read.All`, `ChannelMessage.Send`, `User.Read.All`, `offline_access`; then grant admin consent.",
      "Certificates & secrets → New client secret.",
      "Add a dedicated bot user to the team, then sign in as it once (e.g. MSAL device-code flow) to get the first refresh token.",
      "Set `TEAMS_TENANT_ID`, `TEAMS_CLIENT_ID`, `TEAMS_CLIENT_SECRET` and `TEAMS_REFRESH_TOKEN` (locally and in Dagster+), and give the components a durable `oauth_state_dir` for rotated tokens.",
    ],
  ],
];

export function setupSteps(a: AccountNeeded): string[] | null {
  const hit = SETUP.find(([re]) => re.test(a.service));
  return hit ? hit[1] : null;
}
