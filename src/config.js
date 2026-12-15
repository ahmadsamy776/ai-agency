import 'dotenv/config';

const num = (v, d) => (v === undefined || v === '' ? d : Number(v));

export const config = {
  port: num(process.env.PORT, 4000),
  env: process.env.NODE_ENV || 'development',
  db: {
    host: process.env.DB_HOST || '127.0.0.1',
    port: num(process.env.DB_PORT, 3306),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'ai_agency',
    // MySQL 8 caching_sha2_password needs the server's RSA key on non-TLS connections.
    // Fetching it is only safe when there is no network path, so allow it for loopback hosts only.
    allowPublicKeyRetrieval: ['127.0.0.1', 'localhost', '::1'].includes(process.env.DB_HOST || '127.0.0.1'),
  },
  ai: {
    // auto = Anthropic if its key is set, else Gemini, else OpenAI, else offline mock ($0).
    provider: process.env.AI_PROVIDER || 'auto',
    anthropicKey: process.env.ANTHROPIC_API_KEY || '',
    openaiKey: process.env.OPENAI_API_KEY || '',
    geminiKey: process.env.GEMINI_API_KEY || '',
    models: {
      light: process.env.AI_MODEL_LIGHT || 'claude-haiku-5-5',
      smart: process.env.AI_MODEL_SMART || 'claude-sonnet-5-5',
    },
    geminiModels: {
      light: process.env.GEMINI_MODEL_LIGHT || 'gemini-3.5-flash-lite',
      smart: process.env.GEMINI_MODEL_SMART || 'gemini-3.8-flash',
    },
    // USD per 1M tokens. 0 on the free tier; set these if you turn on Gemini billing.
    geminiPrice: {
      input: num(process.env.GEMINI_INPUT_USD_PER_MTOK, 0),
      output: num(process.env.GEMINI_OUTPUT_USD_PER_MTOK, 0),
    },
    openaiFallbackModel: process.env.OPENAI_FALLBACK_MODEL || 'gpt-5-mini',
    openaiPrice: {
      input: num(process.env.OPENAI_INPUT_USD_PER_MTOK, 0.25),
      output: num(process.env.OPENAI_OUTPUT_USD_PER_MTOK, 2.0),
    },
  },
  sales: {
    // Below this fit score Karim does not draft a proposal (you can still ask for one).
    minFitScore: num(process.env.SALES_MIN_FIT_SCORE, 50),
  },
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN || '',
    chatId: process.env.TELEGRAM_CHAT_ID || '',
  },
  // Shared secret for n8n -> API webhooks (email intake). Empty disables the webhook.
  intakeToken: process.env.INTAKE_WEBHOOK_TOKEN || '',
  dashboardUrl: process.env.DASHBOARD_URL || 'http://localhost:4000',
  // Job Hunter: Nour checks official read-only job feeds on a schedule.
  hunter: {
    enabled: (process.env.HUNTER_ENABLED ?? 'true') === 'true',
    intervalMin: Math.max(10, num(process.env.HUNTER_INTERVAL_MIN, 15)),
    // Max jobs handed to the AI per run / per day (free AI tiers have small daily limits).
    maxPerRun: num(process.env.HUNTER_MAX_PER_RUN, 3),
    maxPerDay: num(process.env.HUNTER_MAX_PER_DAY, 12),
    // Skip projects that already have more bids than this.
    maxBids: num(process.env.HUNTER_MAX_BIDS, 30),
    minRank: num(process.env.HUNTER_MIN_RANK, 4),
    // Free Freelancer members can only bid while a project's free-bid window is open.
    // true = skip projects whose window closes within HUNTER_MIN_FREE_BID_MINUTES.
    freeBidsOnly: (process.env.HUNTER_FREE_BIDS_ONLY ?? 'true') === 'true',
    minFreeBidMinutes: num(process.env.HUNTER_MIN_FREE_BID_MINUTES, 20),
    languages: (process.env.HUNTER_LANGUAGES ?? 'en,ar').split(',').map((s) => s.trim()).filter(Boolean),
    // Freelancer.com skill names to watch.
    freelancerSkills: (process.env.HUNTER_FREELANCER_SKILLS ??
      'PDF,Word,Microsoft Word,Data Entry,Excel,Powerpoint,Typing,Python,Node.js,n8n,Automation,Zapier,Chatbot,Telegram API,API,Website Design')
      .split(',').map((s) => s.trim()).filter(Boolean),
  },
  // Mail intake: reads Upwork/Mostaql/Khamsat job-alert emails from Gmail over IMAP (read-only).
  mail: {
    enabled: !!(process.env.GMAIL_USER && process.env.GMAIL_APP_PASSWORD),
    host: process.env.IMAP_HOST || 'imap.gmail.com',
    port: num(process.env.IMAP_PORT, 993),
    user: process.env.GMAIL_USER || '',
    pass: (process.env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, ''),
    intervalMin: Math.max(5, num(process.env.MAIL_INTERVAL_MIN, 15)),
    // Mostaql's project digests come about weekly; already-read mails are remembered, so a week is safe.
    lookbackDays: num(process.env.MAIL_LOOKBACK_DAYS, 7),
    maxPerRun: num(process.env.MAIL_MAX_PER_RUN, 4),
    maxPerDay: num(process.env.MAIL_MAX_PER_DAY, 10),
  },
  budget: {
    monthlyUsd: num(process.env.AI_MONTHLY_BUDGET_USD, 50),
    alertPercent: num(process.env.AI_BUDGET_ALERT_PERCENT, 80),
  },
};
