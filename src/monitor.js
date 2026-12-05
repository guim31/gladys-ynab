// -----------------------------------------------------------------------------
// The monitor: reads YNAB every `refresh_interval` minutes, publishes the
// devices and their states, fires the scene triggers and serves the widget and
// the actions.
//
// Devices are published with should_poll: false: the container runs its own
// timer (the core only polls up to one minute, and see the 5.2.0 trap in
// CLAUDE.md). Only the devices added in Gladys get states, triggers, and a
// place in the widget and the actions: the Discover tab is where the user
// picks the accounts and categories Gladys follows.
//
// Triggers, on the change from zero or more to below zero (being in the red
// already when first read is the starting point, not news):
//   - category_overspent: the available amount of a category;
//   - ready_to_assign_negative: Ready to Assign of the budget.
// Back to zero or more re-arms them. What was seen is kept under /data: a
// restart fires nothing twice.
//
// YNAB allows 200 requests per hour and per token: after a 429, no request at
// all until the wait is over (Retry-After, else 15 minutes).
//
// Money is private: the logs only ever hold counts and ids, never an amount,
// a name or the token.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { DEVICE_TYPES, buildDevice, deviceIds } from './devices.js';
import {
  ForbiddenError,
  PlanNotFoundError,
  RateLimitError,
  UnauthorizedError,
  YnabClient,
  localDay,
} from './ynab.js';
import { PHRASES, STATUS, formatAmount, render } from './texts.js';

const logger = createLogger({ name: 'ynab' });

export const WIDGET_KEY = 'overview';
export const TRIGGERS = {
  CATEGORY: 'category_overspent',
  READY_TO_ASSIGN: 'ready_to_assign_negative',
};

const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;

export const DEFAULT_TIMINGS = {
  heartbeatMs: 12 * HOUR,
  // requestWidgetRefresh is rate-limited to one call every 10 s by the core.
  widgetRefreshMs: 10000,
  // Wait after a 429 when YNAB does not say how long.
  rateLimitMs: 15 * MINUTE,
};

// The objects of a snapshot, by device type.
const LISTS = {
  [DEVICE_TYPES.PLAN]: 'plans',
  [DEVICE_TYPES.ACCOUNT]: 'accounts',
  [DEVICE_TYPES.CATEGORY]: 'categories',
};

export class Monitor {
  /**
   * @param {object} options
   * @param {object} options.gladys GladysIntegration (or the SDK fake)
   * @param {object} options.store see src/store.js
   * @param {Function} [options.request] httpRequest (the tests pass a fake YNAB)
   * @param {string} [options.apiUrl] API base (the container tests point it at a fake YNAB)
   * @param {boolean} [options.timers] false: no background timer (tests drive the cycles)
   * @param {Function} [options.now] clock in ms
   * @param {object} [options.timings] overrides of DEFAULT_TIMINGS
   */
  constructor({ gladys, store, request, apiUrl, timers = true, now, timings }) {
    this.gladys = gladys;
    this.store = store;
    this.request = request;
    this.apiUrl = apiUrl;
    this.timers = timers;
    this.now = now ?? (() => Date.now());
    this.timings = { ...DEFAULT_TIMINGS, ...timings };
    this.config = null;
    this.client = null;
    this.data = emptyData();
    this.snapshot = null;
    this.problem = null;
    this.blockedUntil = -Infinity;
    this.lastSuccessAt = null;
    this.lastCycleAt = -Infinity;
    this.discovered = null;
    this.statusMessage = undefined;
    this.cycleTimer = null;
    this.running = null;
    this.lastRefreshAt = -Infinity;
    this.refreshTimer = null;
    this.signature = null;
    this.stopped = false;
    // Keys of the failures already logged, so a repeated one is not logged again.
    this.failing = new Set();
  }

  /** Log a failure once (warn or error), then at debug until `recovered(key)`. */
  failed(key, level, message) {
    if (this.failing.has(key)) {
      logger.debug(message);
      return;
    }
    this.failing.add(key);
    logger[level](message);
  }

  /** One line when a failure logged by `failed(key)` is over. */
  recovered(key, message) {
    if (this.failing.delete(key)) {
      logger.info(message);
    }
  }

  // --- Lifecycle -------------------------------------------------------------

  async start(config) {
    const saved = await this.store.load();
    if (saved?.version === 1) {
      const valid = (value) => value && typeof value === 'object' && !Array.isArray(value);
      this.data = {
        ...emptyData(),
        plan: typeof saved.plan === 'string' ? saved.plan : null,
        readyToAssign: typeof saved.readyToAssign === 'boolean' ? saved.readyToAssign : null,
        categories: valid(saved.categories) ? saved.categories : {},
      };
    }
    this.configure(config);
    logger.info(`Started: YNAB read every ${config.refreshMinutes} min`);
    this.schedule();
    this.runCycle();
  }

  configure(config) {
    this.config = config;
    this.client = config.token
      ? new YnabClient({
          token: config.token,
          plan: config.plan,
          // The budget chosen at the last start stays the one followed.
          preferred: this.data.plan,
          now: this.now,
          ...(this.request ? { request: this.request } : {}),
          ...(this.apiUrl ? { url: this.apiUrl } : {}),
        })
      : null;
    if (!this.client) {
      this.problem = 'noToken';
      logger.warn('Token of YNAB missing');
    }
  }

  /** Reconnection: Gladys may have restarted, publish everything again. */
  async resync(config) {
    if (connectionOf(config) !== connectionOf(this.config)) {
      // The configuration changed while Gladys was away.
      await this.reconfigure(config);
      return;
    }
    this.config = config;
    this.schedule(); // the interval may have changed while Gladys was away
    this.discovered = null;
    await this.publishDiscovered();
    this.statusMessage = undefined;
    await this.updateConnectionStatus();
    this.gladys.forgetPublishedStates?.();
    await this.publishStates();
    this.requestRefresh();
  }

  async reconfigure(config) {
    await this.running;
    this.failing.delete('ynab');
    logger.info('Configuration saved');
    const sameConnection = connectionOf(config) === connectionOf(this.config);
    if (config.token !== this.config?.token) {
      // Another token has its own quota of requests.
      this.blockedUntil = -Infinity;
    }
    if (!sameConnection) {
      // Another token or budget: its data must not be shown under the old one.
      this.snapshot = null;
      this.signature = null;
      this.lastSuccessAt = null;
      this.problem = null;
      this.configure(config);
    } else {
      // Same token and budget: the client keeps its delta, the rest may change.
      this.config = config;
    }
    // The language or the groups may have changed: the devices again.
    this.discovered = null;
    this.schedule();
    await this.runCycle();
    if (this.snapshot) {
      await this.publishDiscovered();
    }
    this.requestRefresh();
  }

  async stop() {
    this.stopped = true;
    clearInterval(this.cycleTimer);
    clearTimeout(this.refreshTimer);
    this.cycleTimer = null;
    await this.running?.catch(() => {});
    await this.store.flush();
  }

  schedule() {
    if (!this.timers || this.stopped) {
      return;
    }
    clearInterval(this.cycleTimer);
    this.cycleTimer = setInterval(() => this.runCycle(), this.config.refreshMinutes * MINUTE);
    this.cycleTimer.unref?.();
  }

  // --- Devices ----------------------------------------------------------------

  /** The snapshot as shown: currency on every object, every visible category. */
  view() {
    const snapshot = this.snapshot;
    if (!snapshot) {
      return null;
    }
    const { currency, decimals } = snapshot.plan;
    const categories = snapshot.categories;
    const count = new Map();
    for (const category of categories) {
      count.set(category.name, (count.get(category.name) ?? 0) + 1);
    }
    return {
      plans: [{ ...snapshot.plan }],
      accounts: snapshot.accounts.map((account) => ({ ...account, currency, decimals })),
      categories: categories.map((category) => ({
        ...category,
        currency,
        decimals,
        // Two categories of the same name in two groups: the group tells them apart.
        label:
          count.get(category.name) > 1 && category.group
            ? `${category.name} (${category.group})`
            : category.name,
      })),
    };
  }

  /** Every object of the last snapshot with its type: [{ type, item, ids }]. */
  entries() {
    const view = this.view();
    if (!view) {
      return [];
    }
    return Object.entries(LISTS).flatMap(([type, list]) =>
      view[list].map((item) => ({ type, item, ids: deviceIds(this.gladys, type, item.id) })),
    );
  }

  /** The device in Gladys of an external id, or undefined. */
  deviceIn(externalId) {
    return (this.gladys.devices ?? []).find((device) => device.external_id === externalId);
  }

  isCreated(externalId) {
    return this.deviceIn(externalId) !== undefined;
  }

  /**
   * The objects of one type whose device is added in Gladys, with `title`, the
   * name given in Gladys (the user may have renamed it).
   */
  created(type) {
    return this.entries()
      .filter((entry) => entry.type === type && this.isCreated(entry.ids.device))
      .map((entry) => ({
        ...entry.item,
        title: this.deviceIn(entry.ids.device).name || entry.item.label || entry.item.name,
      }));
  }

  /** Whether an external id is a device of this integration. */
  owns(externalId) {
    return this.entries().some((entry) => entry.ids.device === externalId);
  }

  // --- Cycles -----------------------------------------------------------------

  runCycle() {
    if (this.running || this.stopped) {
      return this.running;
    }
    this.running = this.cycle()
      .catch((err) => this.failed('cycle', 'error', `Refresh cycle failed: ${err.message}`))
      .finally(() => {
        this.running = null;
      });
    return this.running;
  }

  async cycle() {
    const now = this.now();
    this.lastCycleAt = now;
    if (!this.client) {
      await this.updateConnectionStatus();
      return;
    }
    if (now < this.blockedUntil) {
      logger.debug('Rate limited by YNAB: no request before the wait is over');
      return;
    }
    try {
      this.snapshot = await this.client.snapshot(localDay(now));
      this.problem = null;
      this.lastSuccessAt = this.now();
      this.recovered('ynab', 'YNAB answers again');
    } catch (err) {
      this.problem = problemOf(err);
      if (err instanceof RateLimitError) {
        this.blockedUntil = this.now() + (err.retryAfterMs ?? this.timings.rateLimitMs);
      }
      if (err instanceof PlanNotFoundError) {
        // Another budget, or none: its devices are not offered any more.
        this.snapshot = null;
      }
      this.failed('ynab', 'warn', err.message);
      await this.updateConnectionStatus();
      return;
    }
    const view = this.view();
    logger.debug(
      `Refresh cycle: ${view.accounts.length} accounts, ${view.categories.length} categories`,
    );
    this.recovered('cycle', 'Refresh cycles work again');
    await this.publishDiscovered();
    await this.publishStates();
    await this.checkTriggers();
    this.store.save(this.data);
    await this.updateConnectionStatus();
    const signature = JSON.stringify(this.snapshot);
    if (signature !== this.signature) {
      this.signature = signature;
      this.requestRefresh();
    }
  }

  async publishDiscovered() {
    if (!this.config || !this.snapshot) {
      return;
    }
    // The category groups of the configuration only narrow what the Discover
    // tab offers: a category already added keeps its states, widget and triggers.
    const groups = this.config.categoryGroups;
    const devices = this.entries()
      .filter(
        ({ type, item, ids }) =>
          type !== DEVICE_TYPES.CATEGORY ||
          groups.length === 0 ||
          groups.includes(item.group.toLowerCase()) ||
          this.isCreated(ids.device),
      )
      .map(({ type, item }) => buildDevice(this.gladys, type, item, this.config.language));
    const signature = JSON.stringify(devices);
    if (signature === this.discovered) {
      return;
    }
    try {
      await this.gladys.publishDiscoveredDevices(devices);
      this.discovered = signature;
      this.recovered('discovery', 'Publishing the devices works again');
    } catch (err) {
      this.failed('discovery', 'warn', `Publishing the devices failed: ${err.message}`);
    }
  }

  /** The states of one object; absent values are not sent. */
  statesOf(type, item, ids) {
    const values = {
      plan: () => ({ ready_to_assign: item.readyToAssign, age_of_money: item.ageOfMoney }),
      account: () => ({ balance: item.balance }),
      category: () => ({
        available: item.available,
        spent: item.spent,
        assigned: item.assigned,
      }),
    }[type]();
    return Object.entries(values)
      .filter(([, value]) => value !== null && value !== undefined)
      .map(([key, value]) => ({ device_feature_external_id: ids[key], state: value }));
  }

  async publishStates() {
    if (!this.snapshot) {
      return;
    }
    const states = this.entries()
      .filter(({ ids }) => this.isCreated(ids.device))
      .flatMap(({ type, item, ids }) => this.statesOf(type, item, ids));
    if (states.length === 0) {
      return;
    }
    try {
      await this.gladys.publishChangedStates(states, { heartbeat: this.timings.heartbeatMs });
      this.recovered('publish', 'Publishing the states works again');
    } catch (err) {
      // Sent again at the next cycle (the SDK forgets what Gladys refused).
      this.failed('publish', 'warn', `Publishing the states failed: ${err.message}`);
    }
  }

  async updateConnectionStatus() {
    const connected = this.problem === null && this.lastSuccessAt !== null;
    const message = this.problem ? render(STATUS, this.problem) : undefined;
    const key = JSON.stringify([connected, message]);
    if (key === this.statusMessage) {
      return;
    }
    this.statusMessage = key;
    await this.gladys.setConnectionStatus(connected, message).catch(() => {});
  }

  // --- Scene triggers -----------------------------------------------------------

  async checkTriggers() {
    const language = this.config.language;
    const phrases = PHRASES[language];
    const view = this.view();
    const plan = view.plans[0];
    if (this.data.plan !== plan.id) {
      // Another budget: what was seen of the previous one means nothing.
      Object.assign(this.data, { plan: plan.id, readyToAssign: null, categories: {} });
    }
    const amount = (value) => formatAmount(value, plan.currency, language, plan.decimals);

    // Ready to Assign below zero.
    if (plan.readyToAssign !== null) {
      const negative = plan.readyToAssign < 0;
      const ids = deviceIds(this.gladys, DEVICE_TYPES.PLAN, plan.id);
      if (negative && this.data.readyToAssign === false && this.isCreated(ids.device)) {
        const sent = await this.fire(TRIGGERS.READY_TO_ASSIGN, `Budget ${plan.id}`, {
          device: ids.device,
          amount: plan.readyToAssign,
          currency: plan.currency ?? '',
          text: phrases.readyToAssignNegative({ amount: amount(plan.readyToAssign) }),
        });
        if (sent) {
          this.data.readyToAssign = negative;
        }
        // else tried again at the next cycle
      } else {
        this.data.readyToAssign = negative;
      }
    }

    // Categories in the red, among all those of the budget (a category added
    // later must not fire for a past change).
    const records = this.data.categories;
    const seen = new Set();
    for (const category of this.snapshot.categories) {
      seen.add(category.id);
      if (category.available === null) {
        continue;
      }
      const negative = category.available < 0;
      const ids = deviceIds(this.gladys, DEVICE_TYPES.CATEGORY, category.id);
      if (negative && records[category.id] === false && this.isCreated(ids.device)) {
        const name = this.deviceIn(ids.device).name || category.name;
        const sent = await this.fire(TRIGGERS.CATEGORY, `Category ${category.id}`, {
          device: ids.device,
          name,
          available: category.available,
          spent: category.spent ?? 0,
          currency: plan.currency ?? '',
          text: phrases.categoryOverspent({ name, available: amount(category.available) }),
        });
        if (!sent) {
          continue; // tried again at the next cycle
        }
      }
      records[category.id] = negative;
    }
    for (const id of Object.keys(records)) {
      if (!seen.has(id)) {
        delete records[id];
      }
    }
  }

  async fire(key, line, data) {
    // Ids only: names and amounts stay out of the logs.
    logger.info(`Scene trigger ${key}: ${line}`);
    try {
      await this.gladys.publishSceneEvent(key, data);
      this.recovered('scene', 'Scene triggers work again');
      return true;
    } catch (err) {
      this.failed('scene', 'warn', `Firing the scene trigger failed: ${err.message}`);
      return false;
    }
  }

  // --- Gladys events --------------------------------------------------------------

  async onDeviceCreated(device) {
    if (!this.owns(device?.external_id)) {
      return;
    }
    // The SDK forgot the states of the device: everything is published again.
    await this.publishStates();
    this.requestRefresh();
  }

  /** onPoll fallback: should_poll is false, but a Gladys polling anyway gets an answer. */
  async poll(device) {
    if (!this.owns(device?.external_id)) {
      return;
    }
    if (this.now() - this.lastCycleAt >= (this.config.refreshMinutes * MINUTE) / 2) {
      await this.runCycle();
    } else {
      await this.publishStates();
    }
  }

  /** The snapshot, read again if the last cycle is older than one interval (or `force`). */
  async fresh(force = false) {
    await this.running;
    if (force || this.now() - this.lastCycleAt >= this.config.refreshMinutes * MINUTE) {
      await this.runCycle();
    }
    return this.snapshot;
  }

  // --- Widget -------------------------------------------------------------------

  requestRefresh() {
    if (this.stopped) {
      return;
    }
    const now = this.now();
    const wait = this.lastRefreshAt + this.timings.widgetRefreshMs - now;
    if (wait <= 0) {
      this.lastRefreshAt = now;
      this.gladys.requestWidgetRefresh(WIDGET_KEY);
    } else if (this.timers && !this.refreshTimer) {
      this.refreshTimer = setTimeout(() => {
        this.refreshTimer = null;
        this.requestRefresh();
      }, wait);
      this.refreshTimer.unref?.();
    }
  }
}

/** What identifies the token and the budget of a configuration. */
const connectionOf = (config) => config && JSON.stringify([config.token, config.plan]);

/** The STATUS key of a failed reading. */
export function problemOf(err) {
  if (err instanceof UnauthorizedError) {
    return 'unauthorized';
  }
  if (err instanceof ForbiddenError) {
    return 'forbidden';
  }
  if (err instanceof PlanNotFoundError) {
    return 'planNotFound';
  }
  if (err instanceof RateLimitError) {
    return 'rateLimited';
  }
  return 'unreachable';
}

function emptyData() {
  return { version: 1, plan: null, readyToAssign: null, categories: {} };
}
