// -----------------------------------------------------------------------------
// The `overview` widget and the scene and configuration actions, on the fake
// YNAB: what is shown and told is what was added in Gladys, by the name given
// in Gladys, in the language asked, within the budget of the core; a failure
// is thrown (red in Gladys), a success returned (green).
// -----------------------------------------------------------------------------

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateWidgetContent } from '@gladysassistant/integration-sdk';
import {
  account,
  category,
  createAll,
  createApi,
  createWorld,
  deviceOf,
  fixture,
} from './helpers/world.js';

const plain = (value) => JSON.parse(JSON.stringify(value).replace(/[\u00a0\u202f]/g, ' '));

async function world(t, options = {}) {
  const w = await createWorld(options);
  t.after(() => w.app.stop());
  return w;
}

const content = async (w, language = 'en', settings = {}) => {
  const { success, data } = await w.fake.widgetGet('overview', { language, settings });
  assert.equal(success, true);
  return data.content;
};

const MAIN = new RegExp(
  `:(account:${account(1)}|account:${account(3)}|category:${category(4)}|category:${category(6)})$`,
);

test('the widget shows Ready to Assign, the accounts and categories added', async (t) => {
  const w = await world(t);
  await createAll(w);
  for (const language of ['en', 'fr', 'de', 'es']) {
    assert.deepEqual(validateWidgetContent(await content(w, language)), [], language);
  }
  await createAll(w, (d) => MAIN.test(d.external_id));
  const data = plain(await content(w, 'fr'));
  const status = data.components.find((c) => c.type === 'status');
  assert.deepEqual(
    status.items.slice(0, 4).map((item) => [item.label, item.value, item.color]),
    [
      ['Prêt à affecter', '125,00 €', 'success'],
      ['Compte courant', '2 345,67 €', 'neutral'],
      ['Livret A', '8 000,00 €', 'neutral'],
      ['Carte Visa', '-312,45 €', 'danger'],
    ],
  );
  const list = data.components.find((c) => c.type === 'card-list');
  assert.equal(list.items.length, 8, 'the cap of the core');
  assert.deepEqual(
    list.items
      .slice(0, 4)
      .map((item) => [item.title, item.subtitle, item.badge.text, item.badge.color]),
    [
      ['Loyer', '850,00 € dépensé', '0,00 €', 'warning'],
      ['Électricité', '64,32 € dépensé', '15,68 €', 'success'],
      ['Courses', '382,55 € dépensé', '67,45 €', 'success'],
      ['Divers (Besoins)', '12,00 € dépensé', '38,00 €', 'success'],
    ],
  );
  assert.equal(list.items[2].description, 'Affecté : 450,00 €');
  assert.match(data.components.at(-1).text, /^YNAB · Lu le 05\/12 14:00/);
});

test('the widget uses the names given in Gladys, and its settings hide each block', async (t) => {
  const w = await world(t);
  await w.fake.deviceCreated({ ...deviceOf(w, 'category', category(6)), name: 'Sorties' });
  let data = plain(await content(w, 'en'));
  const list = data.components.find((c) => c.type === 'card-list');
  assert.deepEqual(
    list.items.map((item) => [item.title, item.badge.text, item.badge.color]),
    [['Sorties', '-€32.40', 'danger']],
  );
  data = await content(w, 'en', {
    show_ready_to_assign: false,
    show_accounts: false,
    show_categories: false,
  });
  assert.deepEqual(
    data.components.map((c) => c.type),
    ['text', 'text'],
  );
  assert.equal(data.components[0].text, 'Add devices in Discover');
});

test('the widget before any answer', async (t) => {
  const down = await world(t, { config: { token: 'wrong' } });
  assert.deepEqual((await content(down, 'de')).components, [
    { type: 'text', variant: 'heading', text: 'YNAB antwortet nicht' },
  ]);
});

test('read_balances and read_categories tell the devices added', async (t) => {
  const w = await world(t);
  let { data } = await w.fake.sceneAction('read_balances', {});
  assert.deepEqual(data.outputs, { text: 'Aucun compte ajouté à Gladys.', count: 0, total: 0 });
  await createAll(w, (d) => MAIN.test(d.external_id));
  ({ data } = await w.fake.sceneAction('read_balances', {}));
  assert.deepEqual(plain(data.outputs), {
    text: 'Compte courant : 2 345,67 €. Carte Visa : -312,45 €.',
    count: 2,
    total: 2033.22,
  });
  ({ data } = await w.fake.sceneAction('read_categories', {}));
  assert.deepEqual(plain(data.outputs), {
    text:
      'Prêt à affecter : 125,00 €. Courses : 67,45 € disponibles, 382,55 € dépensés. ' +
      'Restaurants : -32,40 € disponibles, 132,40 € dépensés.',
    count: 2,
    overspent_count: 1,
    ready_to_assign: 125,
  });
});

test('a scene action reads YNAB again when the last reading is old', async (t) => {
  const w = await world(t);
  await createAll(w, (d) => d.external_id.endsWith(`:account:${account(1)}`));
  const requests = w.api.requests.length;
  await w.fake.sceneAction('read_balances', {});
  assert.equal(w.api.requests.length, requests, 'fresh enough');
  w.api.setAccount(1, { balance: 10000 });
  w.clock.advance(16 * 60 * 1000);
  const { data } = await w.fake.sceneAction('read_balances', {});
  assert.equal(plain(data.outputs).text, 'Compte courant : 10,00 €.');
});

test('a scene action fails, in red, when the token is refused', async (t) => {
  const w = await world(t, { config: { token: 'wrong' } });
  const ack = await w.fake.sceneAction('read_categories', {});
  assert.equal(ack.success, false);
  assert.match(ack.error.fr, /refuse le jeton/);
});

test('a scene action keeps the last values while YNAB does not answer', async (t) => {
  const w = await world(t);
  w.api.down = 'network';
  w.clock.advance(16 * 60 * 1000);
  const ack = await w.fake.sceneAction('read_categories', {});
  assert.equal(ack.success, true);
});

test('check_now: green with what YNAB holds, red when it fails', async (t) => {
  const w = await world(t);
  const ok = await w.fake.action('check_now', {});
  assert.equal(ok.success, true);
  assert.equal(
    ok.data.message.fr,
    'Connecté à YNAB, budget « Budget familial » : 4 compte(s) ouvert(s), 8 catégorie(s).',
  );
  w.api.down = 429;
  const failed = await w.fake.action('check_now', {});
  assert.equal(failed.success, false);
  assert.match(failed.error.fr, /200 par heure/);
  const none = await world(t, { config: {} });
  const missing = await none.fake.action('check_now', {});
  assert.equal(missing.success, false);
  assert.match(missing.error.en, /Enter a personal access token/);
});

test('with many accounts, the status list keeps within the 10 rows of the core', async (t) => {
  const api = createApi();
  const accounts = fixture('ynab/accounts.json').data.accounts;
  const many = Array.from({ length: 12 }, (_, i) => ({
    ...accounts[0],
    id: `b0000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`,
    name: `Compte ${i}`,
  }));
  const request = api.request;
  api.request = async (input, options) => {
    if (new URL(input).pathname.endsWith('/accounts')) {
      return {
        status: 200,
        headers: {},
        body: JSON.stringify({ data: { accounts: many, server_knowledge: 1 } }),
      };
    }
    return request(input, options);
  };
  const w = await world(t, { api });
  await createAll(w);
  const data = await content(w, 'en');
  assert.deepEqual(validateWidgetContent(data), []);
  assert.equal(data.components.find((c) => c.type === 'status').items.length, 10);
});
