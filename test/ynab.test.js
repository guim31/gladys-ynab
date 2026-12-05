// -----------------------------------------------------------------------------
// The YNAB client on its own: milliunits, the choice of the plan, the error
// bodies of the API documentation, Retry-After, and the merge of the delta.
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  ForbiddenError,
  PlanNotFoundError,
  RateLimitError,
  UnauthorizedError,
  UnreachableError,
  YnabClient,
  amountOf,
  choosePlan,
  monthOf,
} from '../src/ynab.js';
import { PLAN, TOKEN, createApi, fixture } from './helpers/world.js';

test('milliunits become amounts, rounded to the decimals of the currency', () => {
  assert.equal(amountOf(2345670), 2345.67);
  assert.equal(amountOf(-312450), -312.45);
  assert.equal(amountOf(-4), 0, 'no -0');
  assert.equal(amountOf(1500, 0), 2);
  assert.equal(amountOf(1234, 3), 1.234);
  assert.equal(amountOf(null), null);
  assert.equal(monthOf('2026-12-31'), '2026-12-01');
});

test('the plan: by id, by name, default, else the one modified last', () => {
  const body = fixture('ynab/plans.json');
  assert.equal(choosePlan(body, '').id, PLAN);
  assert.equal(choosePlan(body, '').currency, 'EUR');
  assert.equal(choosePlan(body, 'OLD BUDGET').currency, 'USD');
  assert.equal(choosePlan(body, 'nope'), null);
  // The former names of the API (budgets, default_budget) still work.
  const former = { data: { budgets: body.data.plans, default_budget: null } };
  assert.equal(choosePlan(former, '').id, PLAN);
  assert.equal(choosePlan({ data: { plans: [] } }, ''), null);
  // The plan followed so far wins over the one modified last, while it exists.
  const old = body.data.plans[0].id;
  assert.equal(choosePlan(body, '', old).id, old);
  assert.equal(choosePlan(body, '', 'gone').id, PLAN);
});

test('the errors of the API are told apart', async () => {
  const api = createApi();
  const client = new YnabClient({ token: TOKEN, request: api.request });
  const cases = [
    [403, ForbiddenError],
    [503, UnreachableError],
    ['network', UnreachableError],
  ];
  for (const [down, type] of cases) {
    api.down = down;
    await assert.rejects(client.snapshot('2026-12-05'), type, String(down));
  }
  api.down = 429;
  api.retryAfter = 99999;
  await assert.rejects(client.snapshot('2026-12-05'), (err) => {
    assert.ok(err instanceof RateLimitError);
    assert.equal(err.retryAfterMs, 3600000, 'clamped to an hour');
    return true;
  });
  api.down = false;
  await assert.rejects(
    new YnabClient({ token: 'bad', request: api.request }).snapshot('2026-12-05'),
    UnauthorizedError,
  );
  await assert.rejects(
    new YnabClient({ token: TOKEN, plan: 'nope', request: api.request }).snapshot('2026-12-05'),
    PlanNotFoundError,
  );
});

test('the delta is merged into the accounts known', async () => {
  const api = createApi();
  const client = new YnabClient({ token: TOKEN, request: api.request });
  const first = await client.snapshot('2026-12-05');
  assert.equal(first.accounts.length, 4);
  api.setAccount(1, { balance: 1000, name: 'Courant' });
  const second = await client.snapshot('2026-12-05');
  assert.equal(second.accounts.length, 4);
  assert.deepEqual(second.accounts.find((account) => account.name === 'Courant').balance, 1);
  assert.equal(client.knowledge, 1043);
});

test('the plan list is read again after six hours only', async () => {
  const api = createApi();
  let now = 0;
  const client = new YnabClient({ token: TOKEN, request: api.request, now: () => now });
  await client.snapshot('2026-12-05');
  now += 5 * 3600 * 1000;
  await client.snapshot('2026-12-05');
  now += 2 * 3600 * 1000;
  await client.snapshot('2026-12-05');
  assert.equal(api.routes().filter((route) => route === 'plans').length, 2);
});
