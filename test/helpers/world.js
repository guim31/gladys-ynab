// -----------------------------------------------------------------------------
// A complete test world: the SDK's fake Gladys, a fake YNAB following the
// OpenAPI specification of the YNAB API (1.95: `/plans`, delta requests with
// `last_knowledge_of_server`, the error bodies of its documentation, the 429
// of its rate limit), a manual clock, a temporary /data, and the integration
// wired on top through registerHandlers. Nothing touches the network.
// -----------------------------------------------------------------------------

import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';
import { registerHandlers } from '../../src/app.js';
import { Store } from '../../src/store.js';

process.env.LOG_LEVEL ??= 'silent';
process.env.TZ = 'Europe/Paris';

export const fixture = (name) =>
  JSON.parse(readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8'));

export const TOKEN = 'test-token-0000';
export const CONFIG = { token: TOKEN };
export const PLAN = '3f6c2a1e-7b1d-4c2e-9a51-0d1e2f3a4b5c';
export const OLD_PLAN = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
export const account = (n) => `a0000000-0000-4000-8000-00000000000${n}`;
export const category = (n) => `c0000000-0000-4000-8000-0000000000${String(n).padStart(2, '0')}`;

// 5 December 2026, in the afternoon, Paris time: the month of the fixtures.
export const START = Date.parse('2026-12-05T14:00:00+01:00');

const ERRORS = fixture('ynab/errors.json');

/**
 * Fake YNAB. `api.down`: 'network' (connection refused), a status (429, 403,
 * 500, 503) or false. `api.setAccount(n, patch)` changes an account as YNAB
 * would (its server knowledge moves on), `api.category(n)` gives a category
 * of the month to change.
 */
export function createApi() {
  const plans = fixture('ynab/plans.json');
  const accounts = fixture('ynab/accounts.json').data.accounts.map((item) => ({
    item,
    changedAt: 0,
  }));
  const month = fixture('ynab/month.json');
  const api = {
    down: false,
    retryAfter: null,
    knowledge: 1042,
    requests: [],
    plans,
    month,

    setAccount(n, patch) {
      api.knowledge += 1;
      const entry = accounts.find(({ item }) => item.id === account(n));
      Object.assign(entry.item, patch);
      entry.changedAt = api.knowledge;
    },

    category(n) {
      return month.data.month.categories.find((item) => item.id === category(n));
    },

    async request(input, options = {}) {
      const url = new URL(input);
      api.requests.push({ url, headers: options.headers ?? {} });
      const answer = (status, body, headers = {}) => ({
        status,
        headers,
        body: JSON.stringify(body),
      });
      if (api.down === 'network') {
        throw Object.assign(new Error('getaddrinfo EAI_AGAIN'), { code: 'EAI_AGAIN' });
      }
      if (api.down === 429) {
        const headers = api.retryAfter ? { 'retry-after': String(api.retryAfter) } : {};
        return answer(429, ERRORS['429'], headers);
      }
      if (api.down === 403) {
        return answer(403, ERRORS['403']);
      }
      if (api.down) {
        return { status: api.down, headers: {}, body: '<html>Service unavailable</html>' };
      }
      if (options.headers?.authorization !== `Bearer ${TOKEN}`) {
        return answer(401, ERRORS['401']);
      }
      const path = url.pathname.replace(/^\/v1\//, '').split('/');
      if (path.length === 1 && path[0] === 'plans') {
        return answer(200, plans);
      }
      const known = plans.data.plans.some((plan) => plan.id === path[1]);
      if (path[0] !== 'plans' || !known) {
        return answer(404, ERRORS['404']);
      }
      if (path.length === 3 && path[2] === 'accounts') {
        const since = url.searchParams.get('last_knowledge_of_server');
        const list = accounts
          .filter(({ changedAt }) => since === null || changedAt > Number(since))
          .map(({ item }) => item);
        return answer(200, { data: { accounts: list, server_knowledge: api.knowledge } });
      }
      if (path.length === 4 && path[2] === 'months') {
        if (path[3] === 'current' || path[3] === month.data.month.month) {
          return answer(200, month);
        }
      }
      return answer(404, ERRORS['404']);
    },

    /** Paths requested so far, in order, without `/v1/` and the plan id. */
    routes() {
      return api.requests.map(({ url }) =>
        url.pathname
          .replace(/^\/v1\//, '')
          .replace(/plans\/[^/]+\//, '')
          .concat(url.search),
      );
    },
  };
  return api;
}

/** A manual clock. */
export function createClock(start = START) {
  const clock = {
    time: start,
    now: () => clock.time,
    advance(ms) {
      clock.time += ms;
    },
  };
  return clock;
}

/**
 * @param {object} [options]
 * @param {object} [options.config] raw integration config
 * @param {Array} [options.devices] devices already created in Gladys
 * @param {object} [options.api] from createApi
 * @param {boolean} [options.connect]
 */
export async function createWorld({
  config = CONFIG,
  devices = [],
  api = createApi(),
  connect = true,
  clock = createClock(),
  dataDir = mkdtempSync(join(tmpdir(), 'gladys-ynab-')),
} = {}) {
  const gladys = createFakeGladys({ config, devices });
  const store = new Store(dataDir);
  const app = registerHandlers(gladys, {
    store,
    request: api.request,
    timers: false,
    now: clock.now,
  });
  if (connect) {
    await gladys.connect();
    await app.ready;
    await app.monitor.running;
  }
  return { gladys, fake: gladys.fake, app, monitor: app.monitor, api, clock, store, dataDir };
}

/** Create discovered devices in Gladys, as the user would (all, or those matching). */
export async function createAll(world, filter = () => true) {
  const devices = world.fake.discoveredDevices.filter(filter);
  for (const device of devices) {
    await world.fake.deviceCreated(device);
  }
  return devices;
}

/** The discovered device of a YNAB object: type and id. */
export const deviceOf = (world, type, id) =>
  world.fake.discoveredDevices.find((device) => device.external_id.endsWith(`:${type}:${id}`));

/** External id of one feature of a device. */
export const featureId = (device, key) =>
  device.features.find((feature) => feature.external_id.endsWith(`:${key}`))?.external_id;

/** Run one refresh cycle, `minutes` later. */
export async function cycle(world, minutes = 15) {
  world.clock.advance(minutes * 60 * 1000);
  await world.monitor.runCycle();
}

/**
 * Capture the integration's log lines at `level` and above (LOG_LEVEL is read
 * at every call). Returns the lines as `{ level, text }`.
 */
export function captureLogs(t, level = 'info') {
  const previous = process.env.LOG_LEVEL;
  process.env.LOG_LEVEL = level;
  const lines = [];
  const record = (...args) => {
    const text = args.map((arg) => (arg instanceof Error ? arg.message : String(arg))).join(' ');
    const match = /^\[[^\]]+\] \[(\w+)\]/.exec(text);
    lines.push({ level: match ? match[1].toLowerCase() : 'raw', text });
  };
  t.mock.method(console, 'log', record);
  t.mock.method(console, 'error', record);
  t.after(() => {
    process.env.LOG_LEVEL = previous;
  });
  return lines;
}
