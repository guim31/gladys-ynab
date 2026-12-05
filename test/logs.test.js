// -----------------------------------------------------------------------------
// What the integration writes to `docker logs`: at info, only the lifecycle
// (the start, YNAB lost and back, a scene trigger, a user action), never one
// line per refresh cycle; a failure that repeats at every cycle is logged
// once, plus one line when it is over. Money is private: no amount, no name
// and no token, even at debug.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONFIG,
  PLAN,
  captureLogs,
  category,
  createAll,
  createApi,
  createWorld,
  cycle,
} from './helpers/world.js';

const strip = (line) => line.text.replace(/^\[[^\]]+\] /, '');

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

test('the start is two info lines: the pace, then the id of the budget followed', async (t) => {
  const lines = captureLogs(t, 'info');
  await world(t);
  assert.deepEqual(lines.map(strip), [
    '[INFO] [ynab] Started: YNAB read every 15 min',
    `[INFO] [ynab] Following the YNAB budget ${PLAN}`,
  ]);
});

test('normal refresh cycles write nothing at info', async (t) => {
  const w = await world(t);
  await createAll(w);
  const lines = captureLogs(t, 'info');
  w.api.setAccount(1, { balance: 12000 });
  for (let i = 0; i < 4; i += 1) {
    await cycle(w);
  }
  assert.deepEqual(lines, []);
});

test('a scene trigger is one info line, with ids only', async (t) => {
  const w = await world(t);
  await createAll(w);
  const lines = captureLogs(t, 'info');
  w.api.category(4).balance = -1000;
  await cycle(w);
  assert.deepEqual(lines.map(strip), [
    `[INFO] [ynab] Scene trigger category_overspent: Category ${category(4)}`,
  ]);
});

test('YNAB down at every cycle: one warning, then one line at recovery', async (t) => {
  const api = createApi();
  const w = await world(t, { api });
  const lines = captureLogs(t, 'info');
  api.down = 503;
  for (let i = 0; i < 4; i += 1) {
    await cycle(w);
  }
  assert.deepEqual(lines.map(strip), ['[WARN] [ynab] YNAB answered HTTP 503 (503)']);
  api.down = false;
  await cycle(w);
  assert.deepEqual(lines.slice(1).map(strip), ['[INFO] [ynab] YNAB answers again']);
});

test('even at debug: no amount, no name, no token', async (t) => {
  const lines = captureLogs(t, 'debug');
  const api = createApi();
  const w = await world(t, { api });
  await createAll(w);
  api.category(4).balance = -1000;
  await cycle(w);
  await w.fake.action('check_now', {});
  await w.fake.sceneAction('read_categories', {});
  api.down = 429;
  await cycle(w);
  await w.fake.configUpdated({ ...CONFIG, token: 'wrong-token' });
  const text = lines.map(strip).join('\n');
  assert.ok(lines.length > 5);
  for (const secret of [
    CONFIG.token,
    'wrong-token',
    'Budget familial',
    'Compte courant',
    'Courses',
    'Restaurants',
    '2345',
    '382',
    '125',
  ]) {
    assert.ok(!text.includes(secret), `"${secret}" in the logs`);
  }
});
