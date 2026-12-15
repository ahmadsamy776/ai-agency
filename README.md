# AI Agency

An AI-agent-powered freelance agency that runs on your PC. A small team of AI "employees" finds fit, writes proposals, and plans work. **You are the owner: every binding action waits for you, and the system never sends anything to a platform or client by itself.**

![office](docs/office.png)

## The team

| Name | Role | v1 status | Model tier |
|---|---|---|---|
| **Nour** | Job Scout: reads pasted jobs / email alerts, extracts budget, skills, language, red flags | active | light (Haiku) |
| **Karim** | Sales: fit score 0-100, proposal draft in the job's language, AI-disclosure line when the platform needs it | active | smart (Sonnet) |
| **Mariam** | Project Manager: splits a won job into milestones and tasks | active | smart (Sonnet) |
| Omar, Lina, Youssef, Salma, Hassan | Backend, Frontend, Automation, Design, QA | in the office, get work in a later version | |

## Quick start (Windows, macOS or Linux)

Needs **Node.js 20+** and **MySQL 8** (local install, XAMPP/WAMP, or `docker compose up -d`).

```bash
git clone https://github.com/ahmadsamy776/ai-freelance-agency.git
cd ai-freelance-agency
npm install
cp .env.example .env          # Windows: copy .env.example .env
# edit .env: DB_USER / DB_PASSWORD for your MySQL
npm run db:setup              # creates the DB, tables, staff and platforms
npm start                     # open http://localhost:4000
```

With no API key the app runs in **demo mode** (`AI_PROVIDER=mock`): the whole office works, the staff walk, type and queue at your door, but the AI answers are canned and cost **$0**. Use it to try everything before spending anything.

### Going live with real AI

1. Put your key in `.env`: `ANTHROPIC_API_KEY=...` (from https://console.anthropic.com). `OPENAI_API_KEY` is optional and only used as a fallback.
2. `npm run ai:smoke` makes one tiny Haiku call and prints its cost, to prove the key works.
3. Restart `npm start`. The top bar switches from `DEMO MODE` to `LIVE`.
4. Fill your **Profile** tab (or paste your CV and press "Suggest profile"). Karim only uses facts from your profile.
5. Check each platform's current Terms on AI-assisted work. Disclosure is **ON by default** for every platform; turn it off per platform with `PATCH /api/platforms/:code` once you've confirmed it isn't required.

### Free option: Google Gemini

1. Get a free key at https://aistudio.google.com/apikey (Google account, no card).
2. In `.env`: `AI_PROVIDER=gemini` and `GEMINI_API_KEY=...`. Models default to `gemini-3.5-flash-lite` (light) and `gemini-3.8-flash` (smart); change them with `GEMINI_MODEL_LIGHT` / `GEMINI_MODEL_SMART`.
3. `npm run ai:smoke`, then restart `npm start`.

If a model times out on your key (on 2026-12-15 the larger Flash models hung on a fresh free-tier key while `gemini-3.5-flash-lite` answered in under a second), set both tiers to `gemini-3.5-flash-lite`. Calls time out after 2 minutes.

The free tier costs $0 (the cost ledger records $0), but it has per-minute and per-day request limits. Per-minute limits are retried automatically; when the daily limit is used up, calls fail until midnight Pacific time. Google may use free-tier prompts to improve its products, so keep client secrets out of pasted jobs.

## Automatic job hunting

Nour checks **Freelancer.com's public projects API** every 30 minutes (and on "Look for jobs now" in the Jobs tab). She keeps open projects tagged with your skills, skips ones in other languages, ones with too many bids and ones she has already seen, ranks the rest against your profile without any AI call, and hands the best few to Karim. Karim scores them and drafts a proposal for the good ones, which land in "Waiting for you" with an **Open job** link. You bid on freelancer.com yourself.

- Caps (`HUNTER_MAX_PER_RUN`, `HUNTER_MAX_PER_DAY`) keep free AI tiers within their daily limits.
- **Upwork, Mostaql and Khamsat have no public job feed** (Upwork removed its RSS in 2024; the others offer none), and scraping them breaks their terms. Turn on their email job alerts instead, and set `GMAIL_USER` + `GMAIL_APP_PASSWORD` (a Gmail App Password, which needs 2-Step Verification). Every 15 minutes Nour reads new alert emails from those senders over IMAP, read-only, and each one becomes a job in the same pipeline. One email becomes one job, so digest emails that list several jobs only bring in the first link. (The n8n webhook below still works if you prefer it.)

## How a job flows

```
paste job / email alert ─▶ Nour parses ─▶ Karim scores ─▶ (score ≥ 50) Karim drafts proposal
                                                                   │
                                     "Waiting for you" queue ◀─────┘   Karim walks to your door with a red "!"
                                                │
                           you edit, then Approve / Reject / Redraft
                                                │
                  Approved = ready to send. YOU copy it and send it on the platform, then press "I sent it".
                                                │
                       client accepts ─▶ "Client accepted" ─▶ Mariam plans tasks on the board
```

## Safety rules built into the code

- **No auto-send, ever.** There is no code path that posts to Upwork, Freelancer, Mostaql, Khamsat or a client. Approving only marks a proposal ready; you send it yourself.
- **ToS-friendly intake only:** manual paste and email alerts you already receive. No scraping.
- **Every binding action goes through `approvals`** (send proposal, message client, deliver work, money).
- **Budget cap:** every AI call is checked against `AI_MONTHLY_BUDGET_USD` (default $50). At 80% you get an alert; at 100% AI calls stop until next month.
- **Cost per job:** every call is logged in `ai_calls` with tokens and USD, and the Costs tab shows AI cost vs. what the job pays.

## Configuration (`.env`)

| Variable | Default | What it does |
|---|---|---|
| `AI_PROVIDER` | `auto` | `auto` = Claude if a key is set, else OpenAI, else `mock` |
| `AI_MODEL_LIGHT` / `AI_MODEL_SMART` | `claude-haiku-5-5` / `claude-sonnet-5-5` | Models per tier |
| `AI_MONTHLY_BUDGET_USD` | `50` | Hard monthly cap |
| `AI_BUDGET_ALERT_PERCENT` | `80` | Alert threshold |
| `SALES_MIN_FIT_SCORE` | `50` | Below this, no automatic proposal |
| `TELEGRAM_BOT_TOKEN` / `TELEGRAM_CHAT_ID` | empty | Notifications when someone is waiting for you |
| `INTAKE_WEBHOOK_TOKEN` | empty | Shared secret for the n8n email intake |
| `MOCK_DELAY_MS` | `2500` | How long demo "thinking" takes |

Prices per model live in `src/ai/pricing.js`. A model without a price throws instead of being logged as $0.

## Integrations

**Telegram (notify only).** Create a bot with @BotFather, send it any message, open `https://api.telegram.org/bot<TOKEN>/getUpdates` to read your chat id, put both in `.env`. You get a message for each new approval, each scored job, wins, errors and budget alerts. Decisions still happen in the dashboard.

**Gmail job alerts via n8n.** Turn on saved-search email alerts on each platform. In n8n, import `n8n/gmail-job-alerts.json`, connect your Gmail credential, paste your `INTAKE_WEBHOOK_TOKEN` into the HTTP node header, and activate. New alert emails arrive in Nour's inbox as jobs with `source=email`. The workflow is a starter: n8n node options change between versions, so open both nodes once after import and check them.

## API

All under `/api`.

| Method | Path | |
|---|---|---|
| GET | `/health` | DB + AI mode + queue sizes |
| GET | `/agents`, `/activity` | Office state and feed |
| POST | `/jobs` | `{ text, platform?, url?, autoProcess? }` paste a job |
| GET/PATCH | `/jobs`, `/jobs/:id` | List / details (with proposals, tasks, cost) / edit |
| POST | `/jobs/:id/parse` · `/score` · `/proposals` · `/plan` | Re-run an agent step |
| POST | `/jobs/:id/outcome` | `{ outcome: "won"|"lost", agreedPriceUsd? }` |
| PATCH | `/proposals/:id` | Edit draft |
| POST | `/proposals/:id/mark-sent` | You sent it yourself |
| GET | `/approvals?status=pending` | The "Waiting for you" queue |
| POST | `/approvals/:id/approve` · `/reject` | Decide |
| GET/POST/PATCH | `/tasks` | Task board |
| GET/PUT | `/profile`, POST `/profile/extract` | Profile and CV extraction (suggestion only) |
| GET/PATCH | `/platforms`, `/platforms/:code` | AI disclosure flags |
| GET | `/costs/budget` · `/costs/jobs` · `/costs/jobs/:id` · `/costs/models` | Spend |
| POST | `/intake/email` | n8n webhook, needs `X-Intake-Token` |

Realtime events go to the dashboard over Socket.io: `agent:status`, `activity`, `approval:created`, `approval:decided`, `budget:alert`.

## Project layout

```
src/
  ai/            gateway (budget check → provider → fallback → cost ledger), pricing, providers (anthropic, openai, mock)
  agents/        orchestrator (one task at a time per employee), scout, sales, pm, profileBuilder, prompts
  services/      jobs, proposals, approvals (the gate), tasks, profile, platforms, budget, costLedger, activity
  routes/        REST API
  integrations/  telegram
  db/            migrations/*.sql, migrate.js, seed.js
public/          dashboard: Phaser pixel-art office (all art drawn in code) + side panels
n8n/             importable workflow for Gmail alerts
test/            node:test suite (needs MySQL)
```

## Tests

```bash
npm test
```

Uses a separate database `ai_agency_test` (override with `TEST_DB_NAME`) on the MySQL from your `.env`, which it drops and recreates. Tests run fully offline with mock and fake providers, so they cost nothing.

## Roadmap after v1

- Specialists (Omar, Lina, Youssef, Salma) write code into a Git repo per project; you review by diff.
- Hassan (QA) checks output before your final review.
- Delivery flow with an approval for every client message and delivery.
- Official platform APIs where they allow it.
