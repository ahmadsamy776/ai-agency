import { config } from '../config.js';
import { query } from '../db/pool.js';
import { monthSpendUsd, monthStart } from './costLedger.js';
import { logActivity } from './activity.js';
import { bus, EVENTS } from '../events.js';

export async function budgetStatus({ capUsd = config.budget.monthlyUsd, alertPercent = config.budget.alertPercent } = {}) {
  const spentUsd = await monthSpendUsd();
  const percent = capUsd > 0 ? Math.round((spentUsd / capUsd) * 10000) / 100 : 100;
  return {
    month: monthStart().toISOString().slice(0, 7),
    capUsd,
    spentUsd: Math.round(spentUsd * 1e6) / 1e6,
    remainingUsd: Math.max(0, Math.round((capUsd - spentUsd) * 1e6) / 1e6),
    percent,
    alertPercent,
    alert: percent >= alertPercent,
    exceeded: spentUsd >= capUsd,
  };
}

/** Log a budget alert once per month per threshold ("alert" or "exceeded"). */
export async function maybeAlert(status) {
  const kind = status.exceeded ? 'budget_exceeded' : status.alert ? 'budget_alert' : null;
  if (!kind) return false;
  const [{ n }] = await query(
    'SELECT COUNT(*) AS n FROM activity_log WHERE type = ? AND created_at >= ?',
    [kind, monthStart()],
  );
  if (n > 0) return false;
  const message = status.exceeded
    ? `AI budget reached: $${status.spentUsd.toFixed(2)} / $${status.capUsd}. AI calls are paused.`
    : `AI spend is at ${status.percent}% of the $${status.capUsd} monthly budget.`;
  await logActivity({ type: kind, message, meta: status });
  bus.emit(EVENTS.BUDGET_ALERT, { kind, message, status });
  return true;
}
