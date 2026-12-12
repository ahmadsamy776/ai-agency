import { query } from '../db/pool.js';

export async function recordAiCall(row) {
  const res = await query(
    `INSERT INTO ai_calls (job_id, agent_id, provider, model, purpose, input_tokens, output_tokens,
       cache_read_tokens, cache_write_tokens, cost_usd, latency_ms, status, error_message)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.jobId ?? null, row.agentId ?? null, row.provider, row.model, row.purpose ?? null,
      row.inputTokens ?? 0, row.outputTokens ?? 0, row.cacheReadTokens ?? 0, row.cacheWriteTokens ?? 0,
      row.costUsd ?? 0, row.latencyMs ?? null, row.status ?? 'ok',
      row.errorMessage ? String(row.errorMessage).slice(0, 2000) : null,
    ],
  );
  return res.insertId;
}

/** First instant of the current UTC month. */
export function monthStart(now = new Date()) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
}

export async function monthSpendUsd(now = new Date()) {
  const [row] = await query(
    'SELECT COALESCE(SUM(cost_usd), 0) AS spent FROM ai_calls WHERE created_at >= ?',
    [monthStart(now)],
  );
  return Number(row.spent);
}

/** AI cost vs. what the job pays. */
export async function jobCostSummary(jobId) {
  const [row] = await query(
    `SELECT j.id AS jobId, j.title, j.agreed_price_usd AS agreedPriceUsd,
            j.budget_min AS budgetMin, j.budget_max AS budgetMax, j.currency,
            COALESCE(SUM(c.cost_usd), 0) AS aiCostUsd,
            COUNT(c.id) AS aiCalls,
            COALESCE(SUM(c.input_tokens + c.cache_read_tokens + c.cache_write_tokens), 0) AS inputTokens,
            COALESCE(SUM(c.output_tokens), 0) AS outputTokens
       FROM jobs j LEFT JOIN ai_calls c ON c.job_id = j.id
      WHERE j.id = ? GROUP BY j.id`,
    [jobId],
  );
  if (!row) return null;
  const pay = row.agreedPriceUsd ?? (row.currency === 'USD' ? (row.budgetMax ?? row.budgetMin) : null);
  return {
    ...row,
    aiCostUsd: Number(row.aiCostUsd),
    referencePriceUsd: pay != null ? Number(pay) : null,
    costPercentOfPrice: pay ? Math.round((Number(row.aiCostUsd) / Number(pay)) * 10000) / 100 : null,
  };
}

export async function costsByJob({ limit = 50 } = {}) {
  return query(
    `SELECT j.id AS jobId, j.title, j.status, j.agreed_price_usd AS agreedPriceUsd,
            COALESCE(SUM(c.cost_usd), 0) AS aiCostUsd, COUNT(c.id) AS aiCalls
       FROM jobs j LEFT JOIN ai_calls c ON c.job_id = j.id
      GROUP BY j.id ORDER BY j.id DESC LIMIT ?`,
    [Math.min(Number(limit) || 50, 200)],
  );
}

export async function costsByModelThisMonth(now = new Date()) {
  return query(
    `SELECT provider, model, COUNT(*) AS calls, SUM(cost_usd) AS costUsd,
            SUM(input_tokens) AS inputTokens, SUM(output_tokens) AS outputTokens
       FROM ai_calls WHERE created_at >= ? GROUP BY provider, model ORDER BY costUsd DESC`,
    [monthStart(now)],
  );
}
