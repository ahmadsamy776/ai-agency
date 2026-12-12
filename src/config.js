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
  },
  ai: {
    // auto = Anthropic if its key is set, else OpenAI, else offline mock ($0).
    provider: process.env.AI_PROVIDER || 'auto',
    anthropicKey: process.env.ANTHROPIC_API_KEY || '',
    openaiKey: process.env.OPENAI_API_KEY || '',
    models: {
      light: process.env.AI_MODEL_LIGHT || 'claude-haiku-5-5',
      smart: process.env.AI_MODEL_SMART || 'claude-sonnet-5-5',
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
  budget: {
    monthlyUsd: num(process.env.AI_MONTHLY_BUDGET_USD, 50),
    alertPercent: num(process.env.AI_BUDGET_ALERT_PERCENT, 80),
  },
};
