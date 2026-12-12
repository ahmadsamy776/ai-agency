export class BudgetExceededError extends Error {
  constructor(spentUsd, capUsd) {
    super(`Monthly AI budget reached: $${spentUsd.toFixed(2)} of $${capUsd.toFixed(2)}. Raise AI_MONTHLY_BUDGET_USD or wait for next month.`);
    this.name = 'BudgetExceededError';
    this.status = 402;
    this.spentUsd = spentUsd;
    this.capUsd = capUsd;
  }
}

export class AIUnavailableError extends Error {
  constructor(message, causes = []) {
    super(message);
    this.name = 'AIUnavailableError';
    this.status = 503;
    this.causes = causes;
  }
}

/** The model declined the request (stop_reason "refusal"). */
export class AIRefusalError extends Error {
  constructor(provider, model, category) {
    super(`${provider}/${model} declined the request${category ? ` (${category})` : ''}`);
    this.name = 'AIRefusalError';
    this.category = category ?? null;
  }
}
