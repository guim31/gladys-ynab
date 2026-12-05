// -----------------------------------------------------------------------------
// The refresh cycle against the fake YNAB: requests and their budget, the
// delta of the accounts, devices, states of the devices added in Gladys,
// connection status (wrong token, 429, outage), scene triggers, the
// container's own timer, and what is kept under /data.
// -----------------------------------------------------------------------------

import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG,
  OLD_PLAN,
  PLAN,
  account,
  category,
  createAll,
  createApi,
  createWorld,
  cycle,
  deviceOf,
  featureId,
} from './helpers/world.js';
import { registerHandlers } from '../src/app.js';
import { Store } from '../src/store.js';
import { createFakeGladys } from '@gladysassistant/integration-sdk/testing';

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const last = (w, type, id, key) => w.fake.lastState(featureId(deviceOf(w, type, id), key));
// Intl separates thousands and currencies with narrow no-break spaces.
const plain = (value) => JSON.parse(JSON.stringify(value).replace(/[\u00a0\u202f]/g, ' '));
const events = (w, key) => plain(w.fake.sceneEvents.filter((event) => event.key === key));

test('a cycle costs two requests, with the token, the month of Gladys and the delta', async (t) => {
  const w = await world(t);
  assert.deepEqual(w.api.routes(), ['plans', 'accounts', 'months/2026-12-01']);
  for (const { headers } of w.api.requests) {
    assert.equal(headers.authorization, `Bearer ${CONFIG.token}`);
  }
  await cycle(w);
  assert.deepEqual(w.api.routes().slice(3), [
    'accounts?last_knowledge_of_server=1042',
    'months/2026-12-01',
  ]);
  assert.equal(w.fake.connectionStatus.connected, true);
  // 15 minutes: 8 requests an hour, far under the 200 YNAB allows.
  const before = w.api.requests.length;
  for (let i = 0; i < 4; i += 1) {
    await cycle(w);
  }
  assert.equal(w.api.requests.length - before, 8);
});

test('the plan last modified is chosen by default, another one by its name or id', async (t) => {
  const w = await world(t);
  assert.ok(w.api.requests[1].url.pathname.includes(PLAN));
  assert.equal(deviceOf(w, 'plan', PLAN).name, 'YNAB Budget familial');
  const named = await world(t, { config: { ...CONFIG, plan: 'old BUDGET' } });
  assert.ok(named.api.requests[1].url.pathname.includes(OLD_PLAN));
  assert.equal(deviceOf(named, 'plan', OLD_PLAN).name, 'YNAB Old budget');
  const byId = await world(t, { config: { ...CONFIG, plan: OLD_PLAN } });
  assert.ok(byId.api.requests[1].url.pathname.includes(OLD_PLAN));
});

test('the default plan of YNAB wins when the token has one', async (t) => {
  const api = createApi();
  api.plans.data.default_plan = api.plans.data.plans[0];
  const w = await world(t, { api });
  assert.ok(w.api.requests[1].url.pathname.includes(OLD_PLAN));
});

test('an unknown budget name: the status says so, no device', async (t) => {
  const w = await world(t, { config: { ...CONFIG, plan: 'Nope' } });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.fr, /Aucun budget YNAB/);
  assert.deepEqual(w.fake.discoveredDevices, []);
});

test('devices: the plan, open accounts, visible categories, no internal or hidden one', async (t) => {
  const w = await world(t);
  const devices = w.fake.discoveredDevices;
  assert.equal(devices.filter((d) => d.external_id.includes(':account:')).length, 4);
  assert.equal(deviceOf(w, 'account', account(4)), undefined, 'closed account');
  assert.equal(deviceOf(w, 'category', category(1)), undefined, 'Inflow: Ready to Assign');
  assert.equal(deviceOf(w, 'category', category(9)), undefined, 'hidden category');
  assert.equal(devices.filter((d) => d.external_id.includes(':category:')).length, 8);
  // Two "Divers": their group tells them apart.
  assert.equal(deviceOf(w, 'category', category(5)).name, 'Divers (Besoins)');
  assert.equal(deviceOf(w, 'category', category(7)).name, 'Divers (Envies)');
  assert.equal(deviceOf(w, 'category', category(4)).name, 'Courses');
  assert.equal(deviceOf(w, 'account', account(1)).features[0].unit, 'euro');
  assert.equal(
    devices.every((device) => device.should_poll === false),
    true,
  );
});

test('the category groups of the configuration limit the categories offered', async (t) => {
  const w = await world(t, { config: { ...CONFIG, category_groups: ' factures ; Envies' } });
  const names = w.fake.discoveredDevices
    .filter((d) => d.external_id.includes(':category:'))
    .map((d) => d.name);
  assert.deepEqual(names, ['Loyer', 'Électricité', 'Restaurants', 'Divers (Envies)']);
});

test('only the devices added in Gladys get states, in units of the currency', async (t) => {
  const w = await world(t);
  assert.equal(w.fake.states.length, 0);
  await createAll(w);
  assert.equal(last(w, 'plan', PLAN, 'ready_to_assign'), 125);
  assert.equal(last(w, 'plan', PLAN, 'age_of_money'), 34);
  assert.equal(last(w, 'account', account(1), 'balance'), 2345.67);
  assert.equal(last(w, 'account', account(3), 'balance'), -312.45);
  assert.equal(last(w, 'account', account(5), 'balance'), 15000);
  assert.equal(last(w, 'category', category(4), 'available'), 67.45);
  assert.equal(last(w, 'category', category(4), 'spent'), 382.55);
  assert.equal(last(w, 'category', category(4), 'assigned'), 450);
  assert.equal(last(w, 'category', category(6), 'available'), -32.4);
  // A credit card payment category: its activity is an inflow.
  assert.equal(last(w, 'category', category(10), 'spent'), -312.45);
});

test('a changed balance arrives through the delta, and only it is published', async (t) => {
  const w = await world(t);
  await createAll(w);
  const before = w.fake.states.length;
  await cycle(w);
  assert.equal(w.fake.states.length, before, 'nothing changed');
  w.api.setAccount(1, { balance: 2300000 });
  await cycle(w);
  assert.deepEqual(
    w.fake.states.slice(before).map((s) => [s.device_feature_external_id, s.state]),
    [[featureId(deviceOf(w, 'account', account(1)), 'balance'), 2300]],
  );
  assert.equal(w.api.requests.at(-2).url.searchParams.get('last_knowledge_of_server'), '1042');
});

test('an account closed or deleted in YNAB leaves the list through the delta', async (t) => {
  const w = await world(t);
  w.api.setAccount(2, { closed: true });
  w.api.setAccount(5, { deleted: true });
  await cycle(w);
  assert.equal(deviceOf(w, 'account', account(2)), undefined);
  assert.equal(deviceOf(w, 'account', account(5)), undefined);
  assert.ok(deviceOf(w, 'account', account(1)));
});

test('the container reads YNAB on its own timer, without onPoll', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval'] });
  const api = createApi();
  const gladys = createFakeGladys({ config: { ...CONFIG, refresh_interval: '30' } });
  const app = registerHandlers(gladys, {
    store: new Store(mkdtempSync(join(tmpdir(), 'gladys-ynab-'))),
    request: api.request,
    now: () => Date.parse('2026-12-05T14:00:00+01:00'),
  });
  t.after(() => app.stop());
  await gladys.connect();
  await app.ready;
  await app.monitor.running;
  const first = api.requests.length;
  t.mock.timers.tick(30 * 60 * 1000);
  await app.monitor.running;
  assert.equal(api.requests.length, first + 2);
});

test('onDeviceCreated publishes the states of the new device and refreshes the widget', async (t) => {
  const w = await world(t);
  const refreshes = w.fake.widgetRefreshes.length;
  w.clock.advance(20000);
  await w.fake.deviceCreated(deviceOf(w, 'account', account(2)));
  assert.equal(last(w, 'account', account(2), 'balance'), 8000);
  assert.equal(w.fake.widgetRefreshes.length, refreshes + 1);
});

test('category overspent: on the change into the red, once, for the categories added', async (t) => {
  const w = await world(t);
  await createAll(w, (d) => /:category:/.test(d.external_id));
  await cycle(w);
  assert.equal(events(w, 'category_overspent').length, 0, 'Restaurants already red: the start');
  w.api.category(4).balance = -5000;
  w.api.category(4).activity = -455000;
  await cycle(w);
  await cycle(w);
  assert.deepEqual(
    events(w, 'category_overspent').map((e) => e.data),
    [
      {
        device: deviceOf(w, 'category', category(4)).external_id,
        name: 'Courses',
        available: -5,
        spent: 455,
        currency: 'EUR',
        text: 'Courses est dans le rouge : -5,00 € disponibles.',
      },
    ],
  );
  // Covered, then red again: news again.
  w.api.category(4).balance = 0;
  await cycle(w);
  w.api.category(4).balance = -1000;
  await cycle(w);
  assert.equal(events(w, 'category_overspent').length, 2);
});

test('category overspent: a category not added fires nothing, even added later', async (t) => {
  const w = await world(t);
  w.api.category(3).balance = -1000;
  await cycle(w);
  await createAll(w, (d) => d.external_id.endsWith(`:category:${category(3)}`));
  await cycle(w);
  assert.equal(events(w, 'category_overspent').length, 0);
});

test('the name given in Gladys is the one of the trigger', async (t) => {
  const w = await world(t);
  const device = deviceOf(w, 'category', category(4));
  await w.fake.deviceCreated({ ...device, name: 'Supermarché' });
  w.api.category(4).balance = -1000;
  await cycle(w);
  assert.equal(events(w, 'category_overspent')[0].data.name, 'Supermarché');
});

test('Ready to Assign negative: once on the change, re-armed above zero', async (t) => {
  const w = await world(t, { config: { ...CONFIG, language: 'en' } });
  await createAll(w, (d) => d.external_id.includes(':plan:'));
  w.api.month.data.month.to_be_budgeted = -20500;
  await cycle(w);
  await cycle(w);
  assert.deepEqual(
    events(w, 'ready_to_assign_negative').map((e) => e.data),
    [
      {
        device: deviceOf(w, 'plan', PLAN).external_id,
        amount: -20.5,
        currency: 'EUR',
        text: 'Ready to Assign is negative: -€20.50. More money is assigned than you have.',
      },
    ],
  );
  w.api.month.data.month.to_be_budgeted = 0;
  await cycle(w);
  w.api.month.data.month.to_be_budgeted = -1000;
  await cycle(w);
  assert.equal(events(w, 'ready_to_assign_negative').length, 2);
});

test('what was seen survives a restart: nothing fires twice', async (t) => {
  const first = await createWorld();
  await createAll(first, (d) => d.external_id.endsWith(`:category:${category(4)}`));
  first.api.category(4).balance = -1000;
  await cycle(first);
  await first.app.stop();
  assert.equal(events(first, 'category_overspent').length, 1);
  const again = await world(t, {
    dataDir: first.dataDir,
    devices: first.fake.devices,
    api: first.api,
  });
  await cycle(again);
  assert.equal(events(again, 'category_overspent').length, 0);
});

test('a failed scene event is sent again at the next cycle', async (t) => {
  const w = await world(t);
  await createAll(w, (d) => d.external_id.endsWith(`:category:${category(4)}`));
  const original = w.gladys.publishSceneEvent.bind(w.gladys);
  let fail = true;
  t.mock.method(w.gladys, 'publishSceneEvent', async (...args) => {
    if (fail) {
      throw new Error('HTTP 429');
    }
    return original(...args);
  });
  w.api.category(4).balance = -1000;
  await cycle(w);
  assert.equal(events(w, 'category_overspent').length, 0);
  fail = false;
  await cycle(w);
  assert.equal(events(w, 'category_overspent').length, 1);
});

test('a wrong token: the status says so, then a good one connects', async (t) => {
  const w = await world(t, { config: { token: 'wrong' } });
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.fr, /refuse le jeton/);
  assert.deepEqual(w.fake.discoveredDevices, []);
  await w.fake.configUpdated({ token: 'Bearer test-token-0000' });
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('429: no request at all until the wait of Retry-After is over', async (t) => {
  const w = await world(t);
  const devices = w.fake.discoveredDevices.length;
  w.api.down = 429;
  w.api.retryAfter = 1800;
  await cycle(w);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /200 per hour/);
  assert.equal(w.fake.discoveredDevices.length, devices, 'the devices stay');
  const requests = w.api.requests.length;
  w.api.down = false;
  await cycle(w, 15);
  assert.equal(w.api.requests.length, requests, 'still waiting');
  await cycle(w, 15);
  assert.ok(w.api.requests.length > requests);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('429 without Retry-After: 15 minutes of wait', async (t) => {
  const w = await world(t);
  w.api.down = 429;
  await cycle(w);
  const requests = w.api.requests.length;
  w.api.down = false;
  w.clock.advance(14 * 60 * 1000);
  await w.monitor.runCycle();
  assert.equal(w.api.requests.length, requests);
  await cycle(w, 1);
  assert.ok(w.api.requests.length > requests);
});

test('an outage, a lapsed subscription, then back', async (t) => {
  const w = await world(t);
  w.api.down = 'network';
  await cycle(w);
  assert.match(w.fake.connectionStatus.message.en, /does not answer/);
  w.api.down = 503;
  await cycle(w);
  assert.match(w.fake.connectionStatus.message.en, /does not answer/);
  w.api.down = 403;
  await cycle(w);
  assert.match(w.fake.connectionStatus.message.en, /subscription/);
  w.api.down = false;
  await cycle(w);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('no token: the status says so, nothing is requested', async (t) => {
  const w = await world(t, { config: {} });
  assert.equal(w.api.requests.length, 0);
  assert.equal(w.fake.connectionStatus.connected, false);
  assert.match(w.fake.connectionStatus.message.en, /Enter a personal access token/);
});

test('a plan deleted in YNAB: the plans are read again', async (t) => {
  const w = await world(t);
  w.api.plans.data.plans = w.api.plans.data.plans.filter((plan) => plan.id !== PLAN);
  await cycle(w);
  assert.ok(deviceOf(w, 'plan', OLD_PLAN));
  assert.equal(w.monitor.snapshot.plan.id, OLD_PLAN);
});

test('the first hour of a month YNAB does not have yet: its current month', async (t) => {
  const api = createApi();
  api.month.data.month.month = '2026-11-01';
  const w = await world(t, { api });
  assert.deepEqual(w.api.routes().slice(-2), ['months/2026-12-01', 'months/current']);
  assert.equal(w.fake.connectionStatus.connected, true);
});

test('a reconnection publishes the devices and the states again', async (t) => {
  const w = await world(t);
  await createAll(w);
  const before = w.fake.states.length;
  await w.gladys.disconnect();
  await w.gladys.connect();
  assert.ok(w.fake.states.length > before);
});

test('"Update" in the Discover tab publishes the states again', async (t) => {
  const w = await world(t);
  const [device] = await createAll(w, (d) => d.external_id.endsWith(`:account:${account(1)}`));
  const before = w.fake.states.length;
  await w.fake.deviceUpdated(device);
  assert.equal(w.fake.states.length, before + 1);
});

test('another token: the data of the previous one is dropped', async (t) => {
  const w = await world(t);
  assert.ok(w.monitor.snapshot);
  await w.fake.configUpdated({ token: 'another' });
  assert.equal(w.monitor.snapshot, null);
});

test('the category groups narrow the Discover tab, not the categories already added', async (t) => {
  const w = await world(t);
  await createAll(w, (d) => d.external_id.endsWith(`:category:${category(4)}`));
  await w.fake.configUpdated({ ...CONFIG, category_groups: 'Factures' });
  assert.ok(deviceOf(w, 'category', category(4)), 'Courses stays offered');
  assert.equal(deviceOf(w, 'category', category(6)), undefined, 'Restaurants is not');
  w.api.category(4).balance = -1000;
  await cycle(w);
  assert.equal(last(w, 'category', category(4), 'available'), -1);
  assert.equal(events(w, 'category_overspent').length, 1);
});

test('budget empty in the settings: the one followed is kept when another is edited', async (t) => {
  const w = await world(t);
  w.api.plans.data.plans[0].last_modified_on = '2026-12-05T13:00:00.000Z';
  await cycle(w, 7 * 60);
  assert.equal(w.monitor.snapshot.plan.id, PLAN);
  // And after a restart, from /data.
  await w.app.stop();
  const again = await world(t, { dataDir: w.dataDir, api: w.api });
  assert.equal(again.monitor.snapshot.plan.id, PLAN);
});

test('a refresh interval changed alone keeps the reading and its delta', async (t) => {
  const w = await world(t);
  const before = w.api.requests.length;
  await w.fake.configUpdated({ ...CONFIG, refresh_interval: '30' });
  assert.ok(w.monitor.snapshot);
  assert.deepEqual(w.api.routes().slice(before), [
    'accounts?last_knowledge_of_server=1042',
    'months/2026-12-01',
  ]);
});
