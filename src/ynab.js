// -----------------------------------------------------------------------------
// YNAB client: the official API `https://api.ynab.com/v1` with a personal
// access token (Bearer), GET only. YNAB renamed budgets "plans" in its API
// (OpenAPI 1.95: `/plans`, `data.plans`, `default_plan`); the parsing also
// accepts the former `budgets` keys.
//
//   plans                                       the plans of the token: id, name,
//                                               currency (once, then every 6 h)
//   plans/{id}/accounts?last_knowledge_of_server  delta: only what changed since
//                                               the last reading, merged here
//   plans/{id}/months/{YYYY-MM-01}               Ready to Assign, Age of Money and
//                                               every category of the month
//
// Two requests per cycle. YNAB allows 200 requests per hour and per token, in
// a rolling hour, then answers 429. Amounts arrive in milliunits (1000 = one
// unit of the currency): converted here, and nothing of them is logged.
// Shapes follow the OpenAPI specification: test/fixtures/ynab.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { httpRequest } from './http.js';

const logger = createLogger({ name: 'ynab' });

export const API_URL = 'https://api.ynab.com/v1';
const PLANS_TTL_MS = 6 * 60 * 60 * 1000;

/** A refusal of YNAB with its error id (401, 403.1, 404.2, 429...). */
export class YnabError extends Error {
  constructor(message, status, id) {
    super(message);
    this.status = status;
    this.id = id;
  }
}
export class UnauthorizedError extends YnabError {}
export class ForbiddenError extends YnabError {}
export class PlanNotFoundError extends YnabError {}
/** 429: `retryAfterMs` when YNAB says how long to wait. */
export class RateLimitError extends YnabError {
  constructor(message, retryAfterMs) {
    super(message, 429, '429');
    this.retryAfterMs = retryAfterMs;
  }
}
/** A request that did not reach YNAB, or an answer that is not its API. */
export class UnreachableError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

/** Milliunits to an amount, rounded to the decimals of the currency. */
export function amountOf(milliunits, decimals = 2) {
  if (typeof milliunits !== 'number' || !Number.isFinite(milliunits)) {
    return null;
  }
  const factor = 10 ** Math.min(Math.max(decimals, 0), 3);
  // `|| 0`: no -0 published.
  return Math.round((milliunits / 1000) * factor) / factor || 0;
}

/** The first day of the month of a day (YYYY-MM-DD), as YNAB names its months. */
export const monthOf = (day) => `${day.slice(0, 7)}-01`;

/** Today in the time zone of Gladys (TZ), as YYYY-MM-DD. */
export function localDay(ms) {
  const date = new Date(ms);
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const nameOf = (value, fallback) => String(value ?? '').trim() || fallback;

/** The summary of a plan: id, name, currency and its decimals. */
export function parsePlan(plan) {
  const format = plan.currency_format ?? null;
  return {
    id: String(plan.id),
    name: nameOf(plan.name, 'YNAB'),
    currency: typeof format?.iso_code === 'string' ? format.iso_code.toUpperCase() : null,
    decimals: Number.isInteger(format?.decimal_digits) ? format.decimal_digits : 2,
    lastModified: plan.last_modified_on ?? '',
  };
}

/**
 * The plan of the configuration among those of the token: by id or by name
 * (without case); empty, the plan followed so far (`preferred`) while it
 * exists, else the default plan, else the one modified last (what YNAB calls
 * "last-used"). Pinned so: editing another budget in YNAB must not switch the
 * devices of Gladys to it. null when none matches.
 */
export function choosePlan(body, wanted, preferred = null) {
  const data = body?.data ?? {};
  const list = (Array.isArray(data.plans) ? data.plans : data.budgets) ?? [];
  const plans = list.filter((plan) => plan && plan.id).map(parsePlan);
  if (wanted) {
    const key = wanted.toLowerCase();
    return (
      plans.find((plan) => plan.id.toLowerCase() === key) ??
      plans.find((plan) => plan.name.toLowerCase() === key) ??
      null
    );
  }
  const kept = preferred && plans.find((plan) => plan.id === preferred);
  if (kept) {
    return kept;
  }
  const fallback = data.default_plan ?? data.default_budget;
  if (fallback?.id) {
    return parsePlan(fallback);
  }
  return [...plans].sort((a, b) => b.lastModified.localeCompare(a.lastModified))[0] ?? null;
}

export const parseAccount = (account, decimals) => ({
  id: String(account.id),
  name: nameOf(account.name, 'Account'),
  type: account.type ?? null,
  onBudget: account.on_budget !== false,
  balance: amountOf(account.balance, decimals),
});

/** A category of the month: assigned, spent (positive) and available. */
export function parseCategory(category, decimals) {
  const activity = amountOf(category.activity, decimals);
  return {
    id: String(category.id),
    name: nameOf(category.name, 'Category'),
    group: nameOf(category.category_group_name, ''),
    assigned: amountOf(category.budgeted, decimals),
    // YNAB counts spending as a negative activity; a refund makes it positive.
    spent: activity === null ? null : -activity || 0,
    available: amountOf(category.balance, decimals),
  };
}

/** Whether a category is one the user sees in YNAB (not hidden, deleted or internal). */
export const isVisibleCategory = (category) =>
  category && !category.hidden && !category.deleted && !category.internal;

export class YnabClient {
  /**
   * @param {object} options
   * @param {string} options.token personal access token
   * @param {string} [options.plan] name or id of the plan, empty for the last used
   * @param {string} [options.preferred] id of the plan followed so far (kept when `plan` is empty)
   * @param {Function} [options.request] httpRequest (the tests pass a fake YNAB)
   * @param {string} [options.url] API base (the container tests point it at a fake YNAB)
   * @param {Function} [options.now] clock in ms
   */
  constructor({
    token,
    plan = '',
    preferred = null,
    request = httpRequest,
    url = API_URL,
    now = Date.now,
  }) {
    this.preferred = preferred;
    this.token = token;
    this.wanted = plan;
    this.request = request;
    this.url = url.replace(/\/+$/, '');
    this.now = now;
    this.plan = null;
    this.planReadAt = -Infinity;
    // Delta of the accounts: every account known, and the knowledge of YNAB.
    this.accounts = new Map();
    this.knowledge = null;
  }

  async get(path, query = {}) {
    const target = new URL(`${this.url}/${path}`);
    for (const [key, value] of Object.entries(query)) {
      target.searchParams.set(key, String(value));
    }
    let response;
    try {
      response = await this.request(target.toString(), {
        headers: { authorization: `Bearer ${this.token}` },
      });
    } catch (err) {
      const code = err?.code ?? err?.cause?.code;
      throw new UnreachableError(`YNAB unreachable (${code ?? err.message})`, code);
    }
    let body = null;
    try {
      body = JSON.parse(response.body);
    } catch {
      // An HTML page of a proxy or of an outage: told by the status below.
    }
    const id = typeof body?.error?.id === 'string' ? body.error.id : String(response.status);
    const what = `YNAB answered HTTP ${response.status} (${id})`;
    if (response.status === 401) {
      throw new UnauthorizedError(what, 401, id);
    }
    if (response.status === 403) {
      throw new ForbiddenError(what, 403, id);
    }
    if (response.status === 404) {
      throw new PlanNotFoundError(what, 404, id);
    }
    if (response.status === 429) {
      const seconds = Number(response.headers?.['retry-after']);
      // Clamped: a minute at least, the rolling hour of YNAB at most.
      const wait = Number.isFinite(seconds) ? Math.min(Math.max(seconds, 60), 3600) * 1000 : null;
      throw new RateLimitError(what, wait);
    }
    if (response.status !== 200 || !body?.data) {
      throw new UnreachableError(what, response.status);
    }
    return body.data;
  }

  /** Forget the plan and the accounts: another plan, or a plan gone. */
  reset() {
    this.plan = null;
    this.planReadAt = -Infinity;
    this.accounts.clear();
    this.knowledge = null;
  }

  /** The plan of the configuration, read again every 6 hours (renames, currency). */
  async resolvePlan(force = false) {
    if (!force && this.plan && this.now() - this.planReadAt < PLANS_TTL_MS) {
      return this.plan;
    }
    const plan = choosePlan(
      { data: await this.get('plans') },
      this.wanted,
      this.plan?.id ?? this.preferred,
    );
    if (!plan) {
      this.reset();
      throw new PlanNotFoundError('No plan of YNAB matches the configuration', 404, 'plan');
    }
    if (this.plan && this.plan.id !== plan.id) {
      this.accounts.clear();
      this.knowledge = null;
    }
    if (this.plan?.id !== plan.id) {
      // An id only: the name of a budget stays out of the logs.
      logger.info(`Following the YNAB budget ${plan.id}`);
    }
    this.plan = plan;
    this.planReadAt = this.now();
    return plan;
  }

  /** The accounts, read in full the first time, then as a delta. */
  async readAccounts(plan) {
    const query = this.knowledge === null ? {} : { last_knowledge_of_server: this.knowledge };
    const data = await this.get(`plans/${encodeURIComponent(plan.id)}/accounts`, query);
    if (!Array.isArray(data.accounts)) {
      throw new UnreachableError('Unexpected answer for the accounts');
    }
    if (this.knowledge === null) {
      this.accounts.clear();
    }
    for (const account of data.accounts) {
      if (account.deleted || account.closed) {
        this.accounts.delete(String(account.id));
      } else {
        this.accounts.set(String(account.id), parseAccount(account, plan.decimals));
      }
    }
    if (Number.isInteger(data.server_knowledge)) {
      this.knowledge = data.server_knowledge;
    }
    return [...this.accounts.values()];
  }

  /** The month of `day`: Ready to Assign, Age of Money and the visible categories. */
  async readMonth(plan, day) {
    const path = `plans/${encodeURIComponent(plan.id)}/months`;
    let data;
    try {
      data = await this.get(`${path}/${monthOf(day)}`);
    } catch (err) {
      // A month YNAB has not created yet (the first hour of a month, in a time
      // zone ahead of UTC): its own current month.
      if (!(err instanceof PlanNotFoundError)) {
        throw err;
      }
      data = await this.get(`${path}/current`);
    }
    const month = data.month;
    if (!month || !Array.isArray(month.categories)) {
      throw new UnreachableError('Unexpected answer for the month');
    }
    return {
      month: String(month.month ?? monthOf(day)).slice(0, 10),
      readyToAssign: amountOf(month.to_be_budgeted, plan.decimals),
      ageOfMoney: Number.isInteger(month.age_of_money) ? month.age_of_money : null,
      categories: month.categories
        .filter(isVisibleCategory)
        .map((category) => parseCategory(category, plan.decimals)),
    };
  }

  /**
   * Everything the integration shows, read now.
   * @param {string} today YYYY-MM-DD in the time zone of Gladys
   */
  async snapshot(today) {
    let plan = await this.resolvePlan();
    let accounts;
    try {
      accounts = await this.readAccounts(plan);
    } catch (err) {
      if (!(err instanceof PlanNotFoundError)) {
        throw err;
      }
      // The plan was deleted, or the configuration names another one now.
      this.reset();
      plan = await this.resolvePlan(true);
      accounts = await this.readAccounts(plan);
    }
    const month = await this.readMonth(plan, today);
    return {
      plan: {
        ...plan,
        month: month.month,
        readyToAssign: month.readyToAssign,
        ageOfMoney: month.ageOfMoney,
      },
      accounts,
      categories: month.categories,
    };
  }
}
