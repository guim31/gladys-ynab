// -----------------------------------------------------------------------------
// The scene actions `read_balances` and `read_categories`, and the
// configuration action `check_now`. They read YNAB again when the last cycle is
// older than one interval, and answer with a sentence a scene can send by
// message or read aloud. Only the devices added in Gladys are told, by the
// name given in Gladys. A failure is thrown (red in Gladys), never returned.
// -----------------------------------------------------------------------------

import { createLogger } from '@gladysassistant/integration-sdk';
import { DEVICE_TYPES } from './devices.js';
import { ActionFailure, PHRASES, STATUS, formatAmount, render } from './texts.js';

const logger = createLogger({ name: 'ynab-actions' });

export const SCENE_ACTIONS = {
  BALANCES: 'read_balances',
  CATEGORIES: 'read_categories',
};
export const CONFIG_ACTION = 'check_now';

/** The view, or the reason there is none, thrown in the four languages. */
async function viewOf(monitor, force = false) {
  await monitor.fresh(force);
  const view = monitor.view();
  const problem = monitor.problem ?? (view ? null : 'unreachable');
  // The last values are better than nothing for a reading, but not a refused token.
  if (problem && (!view || force || !['unreachable', 'rateLimited'].includes(problem))) {
    throw new ActionFailure(render(STATUS, problem));
  }
  return view;
}

const sentence = (parts, none) => (parts.length === 0 ? none : `${parts.join('. ')}.`);
const round = (value) => Math.round(value * 1000) / 1000;

/** Scene action: the balance of every account added. Outputs `text`, `count`, `total`. */
export async function readBalances(monitor) {
  const view = await viewOf(monitor);
  const plan = view.plans[0];
  const language = monitor.config.language;
  const phrases = PHRASES[language];
  const accounts = monitor.created(DEVICE_TYPES.ACCOUNT);
  const parts = accounts.map((account) =>
    phrases.balance({
      name: account.title,
      amount: formatAmount(account.balance, plan.currency, language, plan.decimals),
    }),
  );
  return {
    text: sentence(parts, phrases.noAccount),
    count: accounts.length,
    total: round(accounts.reduce((sum, account) => sum + (account.balance ?? 0), 0)),
  };
}

/**
 * Scene action: Ready to Assign, then every category added.
 * Outputs `text`, `count`, `overspent_count`, `ready_to_assign`.
 */
export async function readCategories(monitor) {
  const view = await viewOf(monitor);
  const plan = view.plans[0];
  const language = monitor.config.language;
  const phrases = PHRASES[language];
  const money = (value) => formatAmount(value, plan.currency, language, plan.decimals);
  const categories = monitor.created(DEVICE_TYPES.CATEGORY);
  const parts = [
    ...(plan.readyToAssign === null
      ? []
      : [phrases.readyToAssign({ amount: money(plan.readyToAssign) })]),
    ...(categories.length === 0
      ? [phrases.noCategory.replace(/\.$/, '')]
      : categories.map((category) =>
          phrases.category({
            name: category.title,
            available: money(category.available),
            spent: money(category.spent),
          }),
        )),
  ];
  return {
    text: sentence(parts, phrases.noCategory),
    count: categories.length,
    overspent_count: categories.filter((category) => category.available < 0).length,
    ready_to_assign: plan.readyToAssign ?? 0,
  };
}

/** Configuration action: a reading now, and what YNAB holds, in every language. */
export async function checkNow(monitor) {
  let view;
  try {
    view = await viewOf(monitor, true);
  } catch (err) {
    logger.info(`Connection test: failed (${monitor.problem ?? 'unreachable'})`);
    throw err;
  }
  logger.info('Connection test: YNAB answers');
  return render(STATUS, 'summary', {
    plan: view.plans[0].name,
    accounts: view.accounts.length,
    categories: view.categories.length,
  });
}
