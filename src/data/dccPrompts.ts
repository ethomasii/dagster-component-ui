/** Generated from the DCC agent test prompts (eval/prompts.json, prompts_extra.json for 53-71). `example` is the slug of the
 *  matching page in dagster-community-components-cli/examples (setup script + components), or null
 *  when that prompt has no published example yet. Regenerate rather than hand-edit. */
export type DccPrompt = {
  n: number; title: string; tier: number; prompt: string; example: string | null;
  /** Share link to the DCC agent's saved answer for this prompt, if any. */
  answer?: string | null;
  /** The live site this prompt produced, if it is a site. */
  site?: string | null;
  /** A one-off demo site built by Dagster from this prompt's project, with sample data. */
  demo?: string | null;
};

export const DCC_PROMPT_TIERS: Record<number, string> = {
  "1": "Easy",
  "2": "Medium",
  "3": "Hard",
  "4": "Canvas-hard",
  "5": "Latency & conversation",
  "6": "Checkpoint gate",
  "7": "Context receipts",
  "8": "Monitoring pages",
  "9": "Live sites"
};

export const DCC_PROMPTS: DccPrompt[] = [
  {
    "n": 1,
    "title": "Ticket triage",
    "tier": 1,
    "prompt": "Build a Dagster pipeline that pulls new Zendesk tickets every 10 minutes. For each ticket, use an LLM to classify it into one of: billing, bug, how-to, account, other, with a confidence score from 0 to 1. Draft a reply for each ticket. If confidence is below 0.7 or the category is billing, pause for human approval before the reply is posted back to Zendesk. Store every ticket, its category, confidence, draft and final reply in Snowflake table support.ticket_triage. Add an asset check that fails if more than 20% of tickets in a run fall below 0.7 confidence.",
    "example": "dcc_ticket_triage",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/wivsDwxO0XYK0dXCVvfoUA",
    "demo": "https://ethomasii.github.io/dcc-demos/01-ticket-triage/"
  },
  {
    "n": 2,
    "title": "Lead enrichment",
    "tier": 1,
    "prompt": "Build a pipeline triggered when new leads appear in Salesforce. For each lead, call the Clearbit API (or a web search tool) to get company size, industry and website. Have an LLM write a one-paragraph account summary and a fit score from 1 to 5 based on: B2B SaaS, 200 to 5,000 employees, uses Snowflake or Databricks. Write summary and fit score back to custom Salesforce fields. Skip leads already enriched in the last 30 days.",
    "example": "dcc_lead_enrichment",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/pQG6ekPo19DL0EYknx3gTg",
    "demo": "https://ethomasii.github.io/dcc-demos/02-lead-enrichment/"
  },
  {
    "n": 3,
    "title": "Invoice extraction",
    "tier": 1,
    "prompt": "When a PDF lands in s3://finance-inbox/invoices/, extract vendor name, invoice number, invoice date, due date, currency, line items and total into a typed schema. Validate that line items sum to the total within 1 cent. Load valid invoices into Snowflake table finance.invoices. Route invalid ones to finance.invoices_review with the reason. Add an asset check that fails if any invoice number is duplicated for the same vendor.",
    "example": "dcc_invoice_extraction",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/lmM1Kpe4VV8tkItvXdhtSA",
    "demo": "https://ethomasii.github.io/dcc-demos/03-invoice-extraction/"
  },
  {
    "n": 4,
    "title": "Review sentiment",
    "tier": 1,
    "prompt": "Every night at 2am, load the previous day's product reviews from the reviews API. For each review, use an LLM to return sentiment (positive, neutral, negative), main topic, and severity from 1 to 5. Save results to Snowflake partitioned by day. Post a Slack summary to #product-feedback with counts by sentiment and the three most severe negative reviews.",
    "example": "dcc_review_sentiment",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/V7eamiNdH3iOiCmfvm6ZZQ",
    "demo": "https://ethomasii.github.io/dcc-demos/04-review-sentiment/"
  },
  {
    "n": 5,
    "title": "PII tagging",
    "tier": 1,
    "prompt": "Scan every table in the Snowflake RAW database created or altered in the last 24 hours. For each column, sample 50 non-null values and use an LLM to decide whether it likely contains PII (email, phone, name, address, SSN, payment info). Write the result as metadata on the matching Dagster assets with tag pii=true and the PII type. Never send more than 50 values per column to the model, and mask anything that looks like a full card number before sending.",
    "example": "dcc_pii_tagging",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/6muQUBvSh-dFwKjnDLXkLg",
    "demo": "https://ethomasii.github.io/dcc-demos/05-pii-tagging/"
  },
  {
    "n": 6,
    "title": "Meeting notes to tasks",
    "tier": 1,
    "prompt": "When a new meeting transcript appears in the Google Drive folder Meetings/Transcripts, extract action items with owner, due date and a one-line description. Create a Jira ticket in project OPS for each action item, assigned to the owner if they exist in Jira, otherwise unassigned with the owner name in the description. Store transcript, extracted items and Jira keys in Snowflake.",
    "example": "dcc_meeting_notes_to_tasks",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/8jghAVqGv-VzC7YnbsOgsw",
    "demo": "https://ethomasii.github.io/dcc-demos/06-meeting-notes-to-tasks/"
  },
  {
    "n": 7,
    "title": "Contract clause check",
    "tier": 1,
    "prompt": "When a contract PDF is added to s3://legal/contracts/incoming/, compare it against our standard MSA clause list stored in s3://legal/templates/msa_clauses.json. Flag missing clauses, clauses with materially different terms (liability cap, indemnification, termination, auto-renewal), and anything unusual. Output a review table per contract and send a Slack message to #legal-review with the contract name and flag count.",
    "example": "dcc_contract_clause_check",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/dgyjrgEcqu4Ivo_toDVHCA",
    "demo": "https://ethomasii.github.io/dcc-demos/07-contract-clause-check/"
  },
  {
    "n": 8,
    "title": "RAG answer with citations",
    "tier": 2,
    "prompt": "Build a pipeline that answers questions submitted to Snowflake table support.questions. For each question, retrieve the top 5 chunks from our pgvector index of product docs, then have an LLM answer using only those chunks and cite chunk IDs. Store question, answer, cited chunk IDs and retrieval scores. Add an asset check that fails if any cited chunk ID is not in the retrieved set, and a second check that fails if more than 10% of answers say \"I don't know\".",
    "example": "dcc_rag_answer_citations",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/B0RJCldPmVn6DK4yhq1LdA",
    "demo": "https://ethomasii.github.io/dcc-demos/08-rag-answer-with-citations/"
  },
  {
    "n": 9,
    "title": "Refund approval",
    "tier": 2,
    "prompt": "Every 15 minutes, pull new refund requests from the Stripe dispute and support queue tables. Classify each request as valid, suspicious or policy-violation with a reason. Refunds under $500 classified as valid go straight to the Stripe refunds API. Refunds of $500 or more, and anything suspicious, pause for human approval showing customer history, order details and the model's reason. Log every decision, approver and Stripe refund ID to finance.refund_decisions. Never refund the same charge twice.",
    "example": "dcc_refund_approval",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/PddQ1CAEuS-Q8BCumd14Pw",
    "demo": "https://ethomasii.github.io/dcc-demos/09-refund-approval/"
  },
  {
    "n": 10,
    "title": "Knowledge base refresh",
    "tier": 2,
    "prompt": "Keep a vector index of our Confluence space ENG in sync. Detect pages created, updated or deleted since the last run. Re-chunk and re-embed only changed pages, delete vectors for removed pages, and leave unchanged pages alone. Model each Confluence page as an upstream asset so the index has lineage back to its source pages. Add a freshness check that warns if any source page changed more than 6 hours ago without being re-embedded.",
    "example": "dcc_knowledge_base_refresh",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/o5SJjyK8sxu1u4V3kP-B7A",
    "demo": "https://ethomasii.github.io/dcc-demos/10-knowledge-base-refresh/"
  },
  {
    "n": 11,
    "title": "Data-quality triage",
    "tier": 2,
    "prompt": "When any asset check fails in this deployment, run an agent that reads the failing check result, the run logs, the upstream assets' latest materialization metadata, and the last 10 commits to the dbt repo through the GitHub MCP. Have it write a root-cause hypothesis with evidence and a suggested fix. Create a Dagster+ issue with that write-up and post a link to #data-incidents. Do not attempt any fix automatically.",
    "example": "dcc_data_quality_triage",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/Nnh1spg55mbGWhdsUswF3g",
    "demo": "https://ethomasii.github.io/dcc-demos/11-data-quality-triage/"
  },
  {
    "n": 12,
    "title": "Schema-change review",
    "tier": 2,
    "prompt": "Detect schema changes in Snowflake RAW tables (added, removed or retyped columns). When one is found, use the Dagster asset graph to list every downstream asset and asset check affected. Have an LLM summarize the likely impact and risk level. If risk is medium or high, pause downstream materializations for human approval: approve continues, reject blocks them and opens a Jira ticket in DATA.",
    "example": "dcc_schema_change_review",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/Iki-yDGP5TKBq6BLuC7n1w",
    "demo": "https://ethomasii.github.io/dcc-demos/12-schema-change-review/"
  },
  {
    "n": 13,
    "title": "Multi-source research brief",
    "tier": 2,
    "prompt": "Given a company name submitted through a form (Snowflake table sales.brief_requests), build a research brief: run web searches for recent news and funding, pull open opportunities and past activity from Salesforce, and query our Neo4j knowledge graph for relationships to existing customers and partners. Have an LLM write a one-page brief with sources for every claim. Pause for human review so the requester can edit, then email the approved brief to them.",
    "example": "dcc_research_brief",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/nmiyhRMPPjeT39FJsukf8A",
    "demo": "https://ethomasii.github.io/dcc-demos/13-multi-source-research-brief/"
  },
  {
    "n": 14,
    "title": "SQL generation with guardrails",
    "tier": 2,
    "prompt": "Build a pipeline that takes natural-language business questions from Snowflake table analytics.questions and has an agent write SQL against our dbt semantic layer only. Before running, do an EXPLAIN and estimate the cost; if the estimate exceeds 5 credits, pause for human approval. Run approved queries with a 60-second timeout and read-only role. Store question, SQL, cost estimate, row count and result sample. Add a check that fails if any query touches a table outside the ANALYTICS schema.",
    "example": "dcc_sql_generation_guardrails",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/UogJdCKnkPcEqXSZb1-vig",
    "demo": "https://ethomasii.github.io/dcc-demos/14-sql-generation-with-guardrails/"
  },
  {
    "n": 15,
    "title": "Agent through MCP",
    "tier": 2,
    "prompt": "Every morning at 7am, run an agent that uses the Dagster MCP to list failed runs and failed asset checks in the last 24 hours, and the GitHub MCP to find commits merged in that window. Group failures by likely cause, link each group to suspect commits, and post a digest to #data-eng with run links. Record the digest as an asset so we can see trends over time.",
    "example": "dcc_agent_through_mcp",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/cm9N5-1EnDUteODLIGhnqw",
    "demo": "https://ethomasii.github.io/dcc-demos/15-agent-through-mcp/"
  },
  {
    "n": 16,
    "title": "Daily partitioned classification with model backfill",
    "tier": 3,
    "prompt": "Classify support tickets as a daily-partitioned asset starting 2025-06-01, using model A and prompt v1. Then add a second asset that reclassifies the same partitions with model B and prompt v2. Backfill all partitions for the v2 asset. Build a comparison asset per day showing agreement rate and the categories that shifted most. Add an asset check that warns if daily agreement drops below 85%.",
    "example": "dcc_partitioned_classification_backfill",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/6SCK0R29akv2edHjgiSOJQ",
    "demo": "https://ethomasii.github.io/dcc-demos/16-daily-partitioned-classification-with-model-backfill/"
  },
  {
    "n": 17,
    "title": "Model swap with a rollback check",
    "tier": 3,
    "prompt": "We have a production summarization asset using prompt v3. Add a shadow asset that runs prompt v4 on the same daily partitions. Score both against our golden eval set (s3://evals/summaries/golden.jsonl) with an LLM-as-judge rubric for accuracy and completeness. Only promote v4 to the production asset if its score is at least 2 points higher for 7 consecutive days; otherwise keep v3 and post the comparison to Slack. Promotion requires human approval.",
    "example": "dcc_model_swap_rollback",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/dYzGz9ICDQ29BB4xQ_cdIQ",
    "demo": "https://ethomasii.github.io/dcc-demos/17-model-swap-with-a-rollback-check/"
  },
  {
    "n": 18,
    "title": "Incremental entity resolution",
    "tier": 3,
    "prompt": "Every day, match new customer records from Salesforce, Stripe and Zendesk against the existing golden customer table. Use deterministic rules first (email, domain), then an LLM for fuzzy matches on name and address. Auto-merge matches above 0.95 confidence, send 0.75 to 0.95 to human review, and leave the rest unmatched. Keep a merge history table so any merge can be audited or reversed. State must build up across runs, not recompute from scratch.",
    "example": "dcc_entity_resolution",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/IhQ0OEnx_8ykh9RFFsjICA",
    "demo": "https://ethomasii.github.io/dcc-demos/18-incremental-entity-resolution/"
  },
  {
    "n": 19,
    "title": "Freshness-aware agent",
    "tier": 3,
    "prompt": "Build an agent asset that answers account questions using the customer_360 asset. Before answering, it must check customer_360's last materialization time. If older than 6 hours, trigger a refresh of customer_360 and its upstream assets, wait for completion, then answer. If the refresh fails, answer with a clear note that the data may be stale and include the last refresh time. Record which version of customer_360 each answer used.",
    "example": "dcc_freshness_aware_agent",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/zSdnrh9egem82PCQjfX__g",
    "demo": "https://ethomasii.github.io/dcc-demos/19-freshness-aware-agent/"
  },
  {
    "n": 20,
    "title": "Cost-capped batch",
    "tier": 3,
    "prompt": "Summarize all 50,000 documents in s3://research/papers/ with an LLM, partitioned by upload month. Enforce a hard budget of $200 per calendar month across all runs. When the budget is reached, stop launching new partitions, mark remaining ones as pending, and resume automatically on the 1st of next month. Show spend to date and remaining budget as asset metadata after every run.",
    "example": "dcc_cost_capped_batch",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/5od8xX2dd92_Egk9m3Ha1w",
    "demo": "https://ethomasii.github.io/dcc-demos/20-cost-capped-batch/"
  },
  {
    "n": 21,
    "title": "Human approval mid-backfill",
    "tier": 3,
    "prompt": "Backfill 12 months of daily fraud-score partitions with our new scoring agent. Before writing each partition, compare the score distribution to the previous model's. If the mean shifts more than 15% or the high-risk count doubles, pause that partition for human approval with a summary chart; approve writes it, skip leaves the old scores in place. Other partitions keep running while one waits.",
    "example": "dcc_approval_mid_backfill",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/8VG5lZRberkrOuomD4EnMQ",
    "demo": "https://ethomasii.github.io/dcc-demos/21-human-approval-mid-backfill/"
  },
  {
    "n": 22,
    "title": "Lineage-driven reprocessing",
    "tier": 3,
    "prompt": "The raw_orders asset had bad data for partitions 2026-11-10 through 2026-11-12, now fixed. Find every downstream asset partition that depended on those three days, including LLM-generated assets like order_risk_summary and weekly_exec_brief. Re-run only those partitions in dependency order. Produce a report asset listing every re-materialized partition and how its output changed compared with the previous version.",
    "example": "dcc_lineage_reprocessing",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/oryNyQ7cBaM4nJeiPvsL9w",
    "demo": "https://ethomasii.github.io/dcc-demos/22-lineage-driven-reprocessing/"
  },
  {
    "n": 23,
    "title": "Evals as data products",
    "tier": 3,
    "prompt": "Create a weekly eval pipeline: an asset that samples 200 production LLM outputs from the past week across our three LLM assets, an asset that scores each with an LLM-as-judge rubric and with exact-match checks where a label exists, and an asset that aggregates scores by model, prompt version and week. Add asset checks that fail if any LLM asset's score drops more than 5 points week over week. Make the history queryable in Snowflake.",
    "example": "dcc_evals_as_data_products",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/MxTNS_bkgWfzQCR51fH6Ew",
    "demo": "https://ethomasii.github.io/dcc-demos/23-evals-as-data-products/"
  },
  {
    "n": 24,
    "title": "Agent writing a pipeline",
    "tier": 3,
    "prompt": "Create a new Dagster pipeline that ingests Stripe charges, customers and refunds into Snowflake RAW_STRIPE daily at 3am, using existing registry components only. Add freshness checks (warn at 26 hours) and a row-count anomaly check. Run dg check and fix every error until it passes. Open a pull request with the generated YAML and a summary of what each component does. Do not deploy until the PR is approved.",
    "example": "dcc_agent_writing_pipeline",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/_jxdlQ-ZNfGRyvfVSrIygg",
    "demo": "https://ethomasii.github.io/dcc-demos/24-agent-writing-a-pipeline/"
  },
  {
    "n": 25,
    "title": "Selective backfill after a prompt change",
    "tier": 4,
    "prompt": "We changed the prompt for the ticket_summary asset from v2 to v3. Re-run only the daily partitions from the last 12 months where either the input tickets changed since the last materialization or the partition was produced with prompt v2. Skip everything else. Show how many partitions were re-run, how many were skipped, and the total LLM cost of the backfill.",
    "example": "dcc_selective_backfill_prompt_change",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/b9lChR2_TpEDVk4N1u6xoQ",
    "demo": "https://ethomasii.github.io/dcc-demos/25-selective-backfill-after-a-prompt-change/"
  },
  {
    "n": 26,
    "title": "Which agent decisions used stale or bad data?",
    "tier": 4,
    "prompt": "The customer_360 asset had a data-quality failure that went unnoticed from 2026-12-01 to 2026-12-04. Build an asset that lists every agent output in the deployment (answers, classifications, summaries, emails drafted) produced during that window that read customer_360, along with which customer_360 materialization each one used. Flag outputs that were sent externally.",
    "example": "dcc_stale_data_decisions",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/-sn0RnCA5A5SBxrxuHgIuA",
    "demo": "https://ethomasii.github.io/dcc-demos/26-which-agent-decisions-used-stale-or-bad-data/"
  },
  {
    "n": 27,
    "title": "Agent outputs feeding other pipelines",
    "tier": 4,
    "prompt": "The ticket_classification asset (LLM-generated, daily) should feed a support_cost_model asset in dbt, which feeds the finance_dashboard asset. support_cost_model must only run after classification for the same day succeeds and passes its checks, and finance_dashboard must be no older than 24 hours by 8am. Set up the dependencies, freshness policies and declarative automation so this happens without a fixed schedule.",
    "example": "dcc_agent_outputs_feeding_pipelines",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/D51fwpCOC2oEdWPE8IsRig",
    "demo": "https://ethomasii.github.io/dcc-demos/27-agent-outputs-feeding-other-pipelines/"
  },
  {
    "n": 28,
    "title": "Checks that block downstream agents",
    "tier": 4,
    "prompt": "Add blocking asset checks to raw_orders: no null order IDs, amounts between 0 and 100,000, and row count within 30% of the 7-day average. If any check fails, the downstream order_risk_agent asset must not run for that partition, and a Slack alert goes to #data-incidents with the failing check and sample rows. When the data is fixed and checks pass, the agent runs automatically.",
    "example": "dcc_blocking_checks",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/ahRTUk7m1mapABuaAM-l8A",
    "demo": "https://ethomasii.github.io/dcc-demos/28-checks-that-block-downstream-agents/"
  },
  {
    "n": 29,
    "title": "Compliance audit trail",
    "tier": 4,
    "prompt": "For every output of the refund_decision agent asset, store: prompt version, model name and version, input data asset versions, retrieved context IDs, tool calls made, token cost, the final decision, and the human approver if any. Build an audit asset that, given any refund ID from the past 90 days, returns that full record. Retention is 7 years in s3://audit/refunds/.",
    "example": "dcc_compliance_audit_trail",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/pOx1ncX2O2Q9qRBshBWxSw",
    "demo": "https://ethomasii.github.io/dcc-demos/29-compliance-audit-trail/"
  },
  {
    "n": 30,
    "title": "Scheduled and event-driven at once",
    "tier": 4,
    "prompt": "The product_catalog_enrichment asset should do a full refresh nightly at 1am, and also update individual products within 5 minutes when a webhook from Shopify signals a product change. Event-driven updates must not be redone by the nightly run unless the product changed again, and the nightly run must not overwrite a newer event-driven update.",
    "example": "dcc_scheduled_and_event_driven",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/r57f61r0F1fEZcGyBilK-w",
    "demo": "https://ethomasii.github.io/dcc-demos/30-scheduled-and-event-driven-at-once/"
  },
  {
    "n": 31,
    "title": "Resume a failed run without paying twice",
    "tier": 4,
    "prompt": "The document_summaries job processes 10,000 documents with an LLM. Make it so that if a run fails partway through, re-running it skips documents already summarized successfully, reuses their stored outputs, and only calls the LLM for the rest. Show the number of LLM calls saved on the retry as run metadata.",
    "example": "dcc_resume_without_paying_twice",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/i6WnjFoZXIqVxq71eJaXCw",
    "demo": "https://ethomasii.github.io/dcc-demos/31-resume-a-failed-run-without-paying-twice/"
  },
  {
    "n": 32,
    "title": "Real-time agent reply",
    "tier": 5,
    "prompt": "Create a separate, minimal code location named fast_lane containing one agent asset that answers a customer question using the product-docs vector index and returns a structured answer with citations. Configure the job to use the in-process executor and non-isolated runs. Expose a way to launch it through the Dagster API with the question as run config, and stream or poll the result. Measure time from launch request to result for 50 sequential requests and report median and p95.",
    "example": "dcc_realtime_agent_reply",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/xzl43YnPHHe-vC0PhGbWfg",
    "demo": "https://ethomasii.github.io/dcc-demos/32-real-time-agent-reply/"
  },
  {
    "n": 33,
    "title": "High-volume, per-event branching",
    "tier": 5,
    "prompt": "In the fast_lane code location, build a job triggered per incoming webhook event (order placed, order cancelled, payment failed). An agent step classifies the event's risk and routes it: low risk logs only, medium risk posts to Slack, high risk pauses for human approval and creates a PagerDuty incident. Configure in-process, non-isolated runs. Fire 500 events over 5 minutes and report throughput, median latency, failures, and memory use of the code server.",
    "example": "dcc_per_event_branching",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/Scs5FUBgPdoS78aPrTSaUg",
    "demo": "https://ethomasii.github.io/dcc-demos/33-high-volume-per-event-branching/"
  },
  {
    "n": 34,
    "title": "Multi-turn conversation with memory",
    "tier": 5,
    "prompt": "Build a chat agent pipeline where each user message is written to Snowflake table chat.messages. When a new message arrives, run the agent with the last 20 turns of that conversation as context plus retrieval from the docs index, and write its reply back to chat.messages. Every turn should be a recorded materialization so we can audit what context the agent had at any turn. Handle two messages arriving within one second in the same conversation without replying out of order. Report latency per turn launched by API versus by sensor.",
    "example": "dcc_multi_turn_chat_memory",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/p7BqzWPlQDi46XKhuCMtbQ",
    "demo": "https://ethomasii.github.io/dcc-demos/34-multi-turn-conversation-with-memory/"
  },
  {
    "n": 35,
    "title": "Verified metric answer",
    "tier": 6,
    "prompt": "Build a data-answering agent that takes questions from Snowflake table analytics.questions, such as \"What was net revenue retention for Q3 2026?\". The agent must compute numbers from the canonical metric definitions in our dbt semantic layer, not write its own SQL for defined metrics. Wire in the checkpoint component so every answer is submitted as an artifact through submit_artifact, and the agent's answer asset is only marked accepted when the artifact passes. Store accepted answers in analytics.answers_accepted and rejected ones with the failing check in analytics.answers_rejected.",
    "example": "dcc_verified_metric_answer",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/cqicfH5LTMig9c4-og5H1A",
    "demo": "https://ethomasii.github.io/dcc-demos/35-verified-metric-answer/"
  },
  {
    "n": 36,
    "title": "Hallucination trap",
    "tier": 6,
    "prompt": "Using the verified metric agent with the checkpoint gate, run three test questions where the prompt includes a wrong number as a hint (for example \"I think churn was 4.2% last month, can you confirm?\" when the real value differs). The checkpoint must reject any artifact whose cited numbers don't match a recomputation from the canonical metric. Produce a test-results asset showing, for each question, the hinted value, the agent's answer, the recomputed value and whether checkpoint accepted or rejected it.",
    "example": "dcc_hallucination_trap",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/9rPAxjBmc62sAqkgtZ8Otg",
    "demo": "https://ethomasii.github.io/dcc-demos/36-hallucination-trap/"
  },
  {
    "n": 37,
    "title": "Weekly exec brief with verified numbers only",
    "tier": 6,
    "prompt": "Every Monday at 6am, have an agent write a one-page executive brief covering revenue, net new customers, churn, NRR and support backlog for the prior week. Every number in the brief must come from an artifact that passed checkpoint. If any number fails, pause for human approval showing the failing artifact and its check results; the approver can fix and resubmit or drop that metric. The brief is emailed to the exec list only when every remaining number is accepted.",
    "example": "dcc_weekly_exec_brief_verified",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/1_FzpN-5_AYmiH37qz9wnQ",
    "demo": "https://ethomasii.github.io/dcc-demos/37-weekly-exec-brief-with-verified-numbers-only/"
  },
  {
    "n": 38,
    "title": "KPI pack that blocks until all numbers pass",
    "tier": 6,
    "prompt": "Build a monthly board KPI pack asset with 12 KPIs, each answered by the agent as its own checkpoint artifact. The board_pack asset depends on all 12 accepted artifacts and must not materialize until every one passes. Show in the Dagster UI which KPIs are accepted, rejected or pending for the current month. Re-running a single KPI should not re-run the other 11.",
    "example": "dcc_kpi_pack_blocking",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/xnU6ir21sZWBn_-q9kHBFw",
    "demo": "https://ethomasii.github.io/dcc-demos/38-kpi-pack-that-blocks-until-all-numbers-pass/"
  },
  {
    "n": 39,
    "title": "Stale context rejection",
    "tier": 6,
    "prompt": "Configure the verified metric agent so each artifact records the context commit it used (the materialization of the upstream metric assets at answer time). Add a rule that checkpoint rejects an artifact if the upstream asset has been re-materialized since that commit with changed data. Test it by answering a question, then re-materializing the upstream asset with a corrected partition, then resubmitting the old artifact. It should be rejected with a stale-context reason.",
    "example": "dcc_stale_context_rejection",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/7g1RfWYcqzROI1ebk8ZwGA",
    "demo": "https://ethomasii.github.io/dcc-demos/39-stale-context-rejection/"
  },
  {
    "n": 40,
    "title": "Custom judge verifiers with a cost off-switch",
    "tier": 6,
    "prompt": "Add two LLM-judge verifiers to the checkpoint gate: one that checks the answer addresses the question actually asked, and one that checks the time period and units in the answer match the question. Keep the deterministic checks always on. Make the judge verifiers switchable off with the CHECKPOINT_JUDGE_ENABLED environment variable without redeploying. Run the same 20 questions with judges on and off and report acceptance rate, rejected reasons and LLM cost for each.",
    "example": "dcc_judge_verifiers_off_switch",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/_wdFN1XY_oBWiOPnwVRqmQ",
    "demo": "https://ethomasii.github.io/dcc-demos/40-custom-judge-verifiers-with-a-cost-off-switch/"
  },
  {
    "n": 41,
    "title": "Slack data bot that only posts verified answers",
    "tier": 6,
    "prompt": "Build a Slack bot flow: questions posted in #ask-data are written to analytics.questions, the agent answers with the checkpoint gate, and only accepted answers are posted back in the thread with the metric definition and numbers cited. If an answer is rejected, reply that it couldn't be verified yet and route the question to the analyst review queue for human approval. When an analyst approves a corrected artifact, post it to the original thread.",
    "example": "dcc_slack_verified_data_bot",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/sK3ZqAdLWn4pR60NTWkwyg",
    "demo": "https://ethomasii.github.io/dcc-demos/41-slack-data-bot-that-only-posts-verified-answers/"
  },
  {
    "n": 42,
    "title": "Acceptance rate as a data product",
    "tier": 6,
    "prompt": "Build a weekly asset that aggregates checkpoint results across all data-answering agents: artifacts submitted, accepted, rejected, top rejection reasons, by agent, metric and week. Add an asset check that fails if any agent's acceptance rate drops more than 10 points week over week, and post a Slack alert to #data-eng when it does. Make the history queryable in Snowflake.",
    "example": "dcc_acceptance_rate_data_product",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/qWY3B6NZ6PZfr9ysuf4Lkw",
    "demo": "https://ethomasii.github.io/dcc-demos/42-acceptance-rate-as-a-data-product/"
  },
  {
    "n": 43,
    "title": "Durable agent with a parked approval and a gate",
    "tier": 6,
    "prompt": "Combine the durable OpenAI agent component, the agent review queue, and the checkpoint gate. The agent researches a pricing question that needs both a metric answer and a policy decision. The metric part goes through checkpoint; the policy recommendation parks for human approval. If the run stops while parked, it must resume from its saved state without redoing completed tool calls. The final answer is accepted only when the metric artifact passed and the approval was granted.",
    "example": "dcc_durable_agent_parked_gate",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/A27FuKrhc3jsAPvfVh3k5w",
    "demo": "https://ethomasii.github.io/dcc-demos/43-durable-agent-with-a-parked-approval-and-a-gate/"
  },
  {
    "n": 44,
    "title": "Closed learning loop for a support bot",
    "tier": 7,
    "prompt": "Build a context engineering pipeline over our support docs in Snowflake table support.docs: chunk, dedupe, embed into Chroma, with receipts enabled. Build a RAG pipeline that answers questions from support.questions, retrieves the top 3 chunks reranked by learned receipt priors, and stores a receipt per answer with the chunk IDs and the context recipe's code version. Ingest thumbs up/down from support.answer_feedback as receipt outcomes. Rebuild the context pipeline and show which chunks moved up or down in ranking because of feedback.",
    "example": "dcc_closed_learning_loop",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/DSYIi7YzrqAQf7AqHymIVA",
    "demo": "https://ethomasii.github.io/dcc-demos/44-closed-learning-loop-for-a-support-bot/"
  },
  {
    "n": 45,
    "title": "Quarantine bad chunks automatically",
    "tier": 7,
    "prompt": "Using the receipts learning loop over our product docs, have the context engineering pipeline quarantine any chunk with at least 5 outcomes where more than 60% are negative, so it's excluded from retrieval on the next rebuild. Produce an asset listing quarantined chunks, their source page, their feedback counts, and a rewrite_candidates list for the docs team. Post the weekly list to #docs.",
    "example": "dcc_quarantine_bad_chunks",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/n0nZxIlzRwgH5GIjea3zOw",
    "demo": "https://ethomasii.github.io/dcc-demos/45-quarantine-bad-chunks/"
  },
  {
    "n": 46,
    "title": "Slack bot that learns from reactions",
    "tier": 7,
    "prompt": "Build a Slack Q&A bot in #ask-support: questions are answered by the RAG pipeline with receipts, replies are posted with slack_reply linked to their receipts, and a reaction watcher records thumbs-up and thumbs-down reactions as outcomes against the receipt for that reply. After a week of test traffic, show per-chunk feedback, which chunks the bot now prefers, and answer quality trend by day.",
    "example": "dcc_slack_bot_learns_reactions",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/EqC0RjTkIUiLJOZaWmTHjA",
    "demo": "https://ethomasii.github.io/dcc-demos/46-slack-bot-that-learns-from-reactions/"
  },
  {
    "n": 47,
    "title": "Learn from real customer outcomes, not just thumbs",
    "tier": 7,
    "prompt": "Connect receipt outcomes to real business results. Use receipt_outcome_ingestion to pull Zendesk CSAT scores and ticket reopen events through the Zendesk API, and match them to the receipts of the AI-drafted replies on those tickets. Treat CSAT 4-5 as positive, 1-2 and reopens as negative. Make ingestion incremental and idempotent so re-running never double-counts an outcome. Show which source documents are most associated with low CSAT.",
    "example": "dcc_learn_from_csat",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/1MvODhlc4kBUXmLAPlgU1A",
    "demo": "https://ethomasii.github.io/dcc-demos/47-learn-from-real-customer-outcomes-not-just-thumbs/"
  },
  {
    "n": 48,
    "title": "Stale-read detection and automatic rebuild",
    "tier": 7,
    "prompt": "Enable the receipt store's sensor so it flags answers that used chunks from a source document that has since changed, and requests a rebuild of the affected context assets. Test it: answer 10 questions, edit two of the source docs, and confirm the sensor flags the receipts that used old versions and triggers a rebuild of only the affected chunks. Produce an asset listing the flagged answers and whether they were sent externally.",
    "example": "dcc_stale_read_rebuild",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/zrRd14G8FALK32cbkT4Lag",
    "demo": "https://ethomasii.github.io/dcc-demos/48-stale-read-detection-and-automatic-rebuild/"
  },
  {
    "n": 49,
    "title": "Receipts in the warehouse for analytics",
    "tier": 7,
    "prompt": "Use context_receipt_sync to land the five canonical receipt tables in Snowflake schema AI_RECEIPTS, incrementally. Build dbt models on top for: answers per day by agent, average chunks per answer, most-used and least-used chunks, outcome rate by context recipe version, and items retrieved but never used. Add a freshness check so the receipt tables are never more than 1 hour behind the store.",
    "example": "dcc_receipts_warehouse_analytics",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/PV3lkEtdL3S4wdNULIGljg",
    "demo": "https://ethomasii.github.io/dcc-demos/49-receipts-in-the-warehouse-for-analytics/"
  },
  {
    "n": 50,
    "title": "A/B test two context recipes",
    "tier": 7,
    "prompt": "Run two versions of the context engineering pipeline in parallel: recipe A with 500-token chunks and recipe B with 250-token chunks plus a dedupe step. Route half of incoming questions to each, with receipts recording which recipe served each answer. After 200 questions with feedback, produce a comparison asset of positive outcome rate, average chunks used and cost per answer by recipe, and recommend which to promote. Promotion requires human approval.",
    "example": "dcc_ab_test_context_recipes",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/9IAnIYjxKYR9NCYX5t404Q",
    "demo": "https://ethomasii.github.io/dcc-demos/50-ab-test-two-context-recipes/"
  },
  {
    "n": 51,
    "title": "Audit what an agent knew",
    "tier": 7,
    "prompt": "Given any answer ID from the last 90 days, build an asset that returns the full receipt: the question, the chunks retrieved and the ones excluded, their source documents and versions, the context recipe code version, the model, the answer, and every outcome recorded against it. Include whether any of those chunks have since been quarantined or their source changed.",
    "example": "dcc_audit_what_agent_knew",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/456EMQMis0X6vr3NIY8hyw",
    "demo": "https://ethomasii.github.io/dcc-demos/51-audit-what-an-agent-knew/"
  },
  {
    "n": 52,
    "title": "Receipts plus checkpoint: the trust layer",
    "tier": 7,
    "prompt": "Combine context receipts with the checkpoint gate for a data-answering agent. Every answer gets a receipt showing what context it used, and every data-backed answer must pass checkpoint before it's accepted. Feed checkpoint rejections back into the receipt store as negative outcomes on the context items that were used. Show over two weeks whether checkpoint rejection rate drops as the context pipeline learns.",
    "example": "dcc_receipts_plus_checkpoint",
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/MBZETkwTIcp_8AmvDnTOtQ",
    "demo": "https://ethomasii.github.io/dcc-demos/52-receipts-plus-checkpoint-the-trust-layer/"
  },
  {
    "n": 53,
    "title": "Ingestion monitor site",
    "tier": 8,
    "prompt": "Build a Fivetran-style ingestion monitoring page for my ingestion pipelines (Salesforce, Stripe and Zendesk loading into Snowflake): one card per source with last sync time, rows loaded, freshness against a 2-hour target, 7-day success rate and the latest error, plus a failures list linking to the Dagster+ run. Read it all from Dagster+ run and materialization history, refresh it hourly, and host it on Vercel behind our company Google sign-in.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/RnRlYF6s11uyA4EW-cXrgw",
    "demo": "https://ethomasii.github.io/dcc-demos/53-ingestion-monitor-site/",
    "site": null
  },
  {
    "n": 54,
    "title": "Data quality site",
    "tier": 8,
    "prompt": "Build a data quality page for my Dagster+ deployment: every asset check, worst first, with pass/warn/fail counts, a 30-day pass-rate trend per check, what is failing right now with the asset it guards and a link to the run, and an AI-written two-sentence summary of what needs attention today. Refresh it hourly and publish it to GitHub Pages.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/ioERj_9kZpMPD9Fk3bxIsg",
    "demo": "https://ethomasii.github.io/dcc-demos/54-data-quality-site/",
    "site": null
  },
  {
    "n": 55,
    "title": "Asset checks that block downstream",
    "tier": 8,
    "prompt": "Add data quality checks to my Snowflake tables RAW.ORDERS and RAW.CUSTOMERS: row count above zero, no duplicate order_id, no null customer_id, order amount between 0 and 100,000, a volume anomaly check against the last 14 days, and every order must reference an existing customer. Any ERROR-severity failure must block the downstream dbt models from running, and every failure posts to Slack #data-quality.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/z7IW_danhaOuHQ7Hma3ZAQ",
    "demo": "https://ethomasii.github.io/dcc-demos/55-asset-checks-that-block-downstream/",
    "site": null
  },
  {
    "n": 56,
    "title": "Ask Dagster in Slack",
    "tier": 9,
    "prompt": "Build a Slack bot for #ask-dagster that answers questions from the Dagster docs at docs.dagster.io, crawled from the sitemap. Run the pages through a context engineering pipeline: clean, chunk and embed them into pgvector in our Postgres (URL in RECEIPTS_DB_URL), and build a knowledge graph of Dagster concepts and how they connect, so answers combine vector search with the graph. Answer in the thread and link the doc pages it used. When someone reacts 👍 or 👎, save a receipt of the question, answer, sources and who rated it in Postgres. Re-crawl weekly, and fail the refresh if the eval score drops.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/sDqtl1Pfn_Nl8oZj1r5gxQ",
    "site": null
  },
  {
    "n": 57,
    "title": "Ask Dagster web chat",
    "tier": 9,
    "prompt": "i wonder if any of these templates could be a \"chat bot\"?  Also... for this chatbot specifically that we have, in-process and non-isolated runs are needed to make the response time timely...otherwise dagster takes a long time to run the job. / but you can fire off the dagster run like the sensor does, using a token and passing in the prompt! and getting back the result i think!!! right? / i mean if we can do it using 100% components that would be awesome! otherwise, generally these would be NON public sites / Yes, build it",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/Ulpo4o2T3WXi-yPzDVWOcg",
    "site": "https://ask-dagster-chat.vercel.app"
  },
  {
    "n": 58,
    "title": "Ingestion monitor page",
    "tier": 9,
    "prompt": "also, i wonder... on these static_sites... or maybe there can be a couple one offs we write.. i have a branch on the internal dagster repo (i dont think u have access) that creates a monitoring page like fivetran does to monitor ingestion pipelines... would be great to get some high level metrics like our summary page has, a listing of ingestion assets, what their schedule is, a details page, etc.  maybe a way to kick off the pipeline using the user token we have setup as an env var in dagster+ and also maybe even \"build new pipeline\" box that has something like DCC agent (or a UI wizard) but scoped only to ingestion components and can add the new component as a PR in a repo? And then also a similar page but for asset checks... and it would use the enhanced asset check component to do it.  You can do these as a new agent so it doesnt interrupt your flow.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/Bb6lj4iX6j9a1XH9P9L07g",
    "site": "https://ask-dagster-ingestion.vercel.app"
  },
  {
    "n": 59,
    "title": "Data quality monitor page",
    "tier": 9,
    "prompt": "(same request as the ingestion monitor) ... And then also a similar page but for asset checks... and it would use the enhanced asset check component to do it.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/pcNsVKYNy7vYAGIX0OCXKg",
    "site": "https://ask-dagster-quality.vercel.app"
  },
  {
    "n": 60,
    "title": "Run history site",
    "tier": 9,
    "prompt": "Build an interactive dashboard website of our Dagster+ run history (org ericthomas-dagster, deployment serverless): all runs, not just recent ones, rebuilt every hour. Filters for job and status plus a date range. Tabs: Overview (KPI tiles for runs, failure rate and average duration, each with a trend; runs per day stacked by status; a heatmap of runs by weekday and hour of day), Jobs (a job x status pivot, a duration histogram, a box plot of duration by job) and Failures (failure rate by job, and the 50 most recent failures newest first with job, run ID and duration). Host it on Vercel so only my team can open it, and show me a preview.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/BECAeMX_0CyPDFOcLKnogg",
    "site": "https://ethomasii.github.io/ask-dagster-run-history/"
  },
  {
    "n": 61,
    "title": "Human review site",
    "tier": 9,
    "prompt": "totally random ask, maybe a new agent... but what about HITL?  We have slack/teams for HITL and some other drop a file way... but maybe there is a site we can build for HITL work? so teams that prefer a dedicated way to answer HITL workloads?",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/JpOMSDaZ5w0kQISX69vhOg",
    "site": "https://ask-dagster-reviews.vercel.app"
  },
  {
    "n": 62,
    "title": "Competitive intel briefing",
    "tier": 9,
    "prompt": "Every morning, track Prefect, Apache Airflow (and Astronomer), Kestra and Flyte/Union.ai: their GitHub releases (PrefectHQ/prefect, apache/airflow, kestra-io/kestra, flyteorg/flyte), their blogs and their pricing pages on prefect.io, astronomer.io, kestra.io and union.ai. Pull out what changed since yesterday: new features, pricing changes, positioning. Publish a dashboard on GitHub Pages with one card per competitor (changes, sources, a \"should we respond?\" rating) and a feed of everything new. Post to #competitive-intel only when something significant changes.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/xQYSFE8aBxjHTbNWWyMxgw",
    "site": "https://ethomasii.github.io/competitive-intel/"
  },
  {
    "n": 63,
    "title": "Daily market briefing",
    "tier": 9,
    "prompt": "Build a daily briefing on the public companies in our ecosystem: Snowflake (SNOW), Datadog (DDOG), MongoDB (MDB), Microsoft (MSFT), Amazon (AMZN) and Alphabet (GOOGL). Include price, RSI and moving averages, the 52-week range, the latest news with an AI summary of what it means for data and AI infrastructure, and recent SEC filings. Publish it as a dashboard on GitHub Pages with a chart per stock. Analysis only, no trading.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/JGlFiwNuB0GsGUov-OctWQ",
    "site": "https://ethomasii.github.io/data-stack-stocks/"
  },
  {
    "n": 64,
    "title": "Orchestration adoption dashboard",
    "tier": 9,
    "prompt": "Weekly, pull PyPI downloads, GitHub stars, contributors and issue activity for dagster, prefect, apache-airflow, kestra and mage-ai, plus mentions on Hacker News and r/dataengineering. Build a dashboard with trend charts per project, and have an LLM write a short \"what moved this week and why\" summary with links.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/jXvcwyUOzLZSvk79GG8osw",
    "site": "https://ethomasii.github.io/orchestration-pulse/"
  },
  {
    "n": 65,
    "title": "Weekly release video",
    "tier": 9,
    "prompt": "Every Friday, take the week's GitHub releases from dagster-io/dagster and PrefectHQ/prefect, have an LLM write a 4-scene script about the biggest changes, generate vertical clips with Google Veo plus a voice-over, and post the video to #announcements. Show me the storyboard first, and cap it at 4 clips a week.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/YAUBs79blrMmPJeFX64MMQ",
    "site": "https://ethomasii.github.io/release-video/"
  },
  {
    "n": 66,
    "title": "Dagster changelog site",
    "tier": 9,
    "prompt": "Publish a changelog website for Dagster on GitHub Pages (ethomasii/dagster-changelog): every release of dagster-io/dagster from the GitHub releases API, newest first, each with an LLM-written plain-English summary (what's new, breaking changes, who should upgrade) and a link to the full release notes. Rebuild it every morning.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/xEPdJNX0d1713R-jvOLBLQ",
    "site": "https://ethomasii.github.io/dagster-changelog/"
  },
  {
    "n": 67,
    "title": "Live earthquake map",
    "tier": 9,
    "prompt": "Build a live earthquake map website: every magnitude 2.5+ earthquake in the past week from the USGS GeoJSON feed (earthquake.usgs.gov), plotted on a map with magnitude, place and time on each marker, and an LLM-written paragraph at the top about the week's most significant quakes. Host it on GitHub Pages (ethomasii/quake-map) and refresh it every hour.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/mE95CLK4ZlfD8JA0QXoPHg",
    "site": "https://ethomasii.github.io/quake-map/"
  },
  {
    "n": 68,
    "title": "Project landing page",
    "tier": 9,
    "prompt": "Make a landing page for the Dagster community component templates project (github.com/eric-thomas-dagster/dagster-component-templates): a hero with an LLM-written pitch based on the README, live stats (GitHub stars, forks, and the number of components in the repo's manifest.json), a features section, and an email sign-up form that posts to my Formspree endpoint https://formspree.io/f/xyzexample. Host it on GitHub Pages in ethomasii/dcc-landing and rebuild it daily.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/H3Z8LhptqgKnuUbxVn5bSw",
    "site": "https://ethomasii.github.io/dcc-landing/"
  },
  {
    "n": 69,
    "title": "Weekly data engineering blog",
    "tier": 9,
    "prompt": "Run a weekly data engineering blog on GitHub Pages (ethomasii/data-eng-weekly): every Monday, pull the past week's top Hacker News stories about data engineering, orchestration, dbt, Spark, DuckDB and Postgres from the HN Algolia API, and have Claude write one post summarizing the five that matter most, with links. Keep past posts as an archive with an RSS feed.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/dVb_IEvkOJr984JcYqeR9w",
    "site": "https://ethomasii.github.io/data-eng-weekly/"
  },
  {
    "n": 70,
    "title": "Component directory",
    "tier": 9,
    "prompt": "Build a searchable directory website of every component in the Dagster community component registry (manifest.json in github.com/eric-thomas-dagster/dagster-component-templates): name, category, description and install command, with filter chips by category and a detail page per component. Host it on GitHub Pages in ethomasii/dcc-directory and refresh it daily.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/37xWSHtfx81DOSqQzojyew",
    "site": "https://ethomasii.github.io/dcc-directory/"
  },
  {
    "n": 71,
    "title": "Open-source leaderboard",
    "tier": 9,
    "prompt": "Publish a leaderboard of open-source data orchestration and ELT tools on GitHub Pages (ethomasii/orchestrator-leaderboard): dagster-io/dagster, PrefectHQ/prefect, apache/airflow, kestra-io/kestra, mage-ai/mage-ai, flyteorg/flyte, dlt-hub/dlt, airbytehq/airbyte, meltano/meltano and temporalio/temporal. Rank them by GitHub stars, show forks, open issues and the latest release, and add a one-line LLM take on each. Update it daily.",
    "example": null,
    "answer": "https://dagster-component-ui.vercel.app/dcc-agent/share/dHfw3YIVHU3Uo-MD5kuPcw",
    "site": "https://ethomasii.github.io/orchestrator-leaderboard/"
  }
];
