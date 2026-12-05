// -----------------------------------------------------------------------------
// The Gladys devices built from what YNAB answers (src/ynab.js):
//
//   plan      the budget (a "plan" in the API): Ready to Assign, Age of Money;
//   account   one per open account: balance (on budget or tracking);
//   category  one per visible category of the month: available, spent and
//             assigned this month.
//
// The platform id is the id YNAB gives the object (a UUID): renaming an account
// or a category in YNAB keeps its device. No account number exists in YNAB, and
// the notes are never read. Every feature is read-only, with should_poll:
// false: the readings run in the container (src/monitor.js).
//
// Couples checked against the Gladys front in test/gladys-rules.test.js.
// -----------------------------------------------------------------------------

import {
  DEVICE_FEATURE_CATEGORIES as CATEGORIES,
  DEVICE_FEATURE_TYPES as TYPES,
  DEVICE_FEATURE_UNITS as UNITS,
} from '@gladysassistant/integration-sdk';
import { NAMES } from './texts.js';

export const DEVICE_TYPES = {
  PLAN: 'plan',
  ACCOUNT: 'account',
  CATEGORY: 'category',
};

export const FEATURE_KEYS = {
  plan: ['ready_to_assign', 'age_of_money'],
  account: ['balance'],
  category: ['available', 'spent', 'assigned'],
};

// Display bounds only (the core never applies them), symmetric: a balance, an
// available amount, Ready to Assign and even a spending (a refund) can be
// negative.
const MAX_AMOUNT = 1e12;
const MAX_DAYS = 3660;

const CURRENCY_UNITS = {
  EUR: UNITS.EURO,
  USD: UNITS.DOLLAR,
  GBP: UNITS.POUND_STERLING,
};

/** The unit of an amount in this currency, or undefined. */
export const unitOf = (currency) => CURRENCY_UNITS[currency];

/** The platform id of an object: its YNAB id, kept to safe characters. */
export const platformIdOf = (id) => String(id).replace(/[^A-Za-z0-9-]/g, '_');

/** External ids of the device of an object and of its features. */
export function deviceIds(gladys, type, id) {
  const ids = gladys.externalIds(type, platformIdOf(id));
  return {
    device: ids.device,
    ...Object.fromEntries(FEATURE_KEYS[type].map((key) => [key, ids.feature(key)])),
  };
}

const feature = (name, externalId, category, type, extra) => ({
  name,
  external_id: externalId,
  category,
  type,
  read_only: true,
  has_feedback: false,
  ...extra,
});

/** The name of a device: the name in YNAB, with the currency when no unit says it. */
const withCurrency = (name, currency) =>
  currency && !unitOf(currency) ? `${name} (${currency})` : name;

const MODELS = {
  plan: 'YNAB budget',
  account: 'YNAB account',
  category: 'YNAB category',
};

/**
 * The discovery payload of an object.
 * @param {object} gladys
 * @param {string} type one of DEVICE_TYPES
 * @param {object} item the normalized object (src/ynab.js), with `currency`
 *   and, for a category, `label` (its name, with its group when two share it)
 * @param {string} language of the feature names
 */
export function buildDevice(gladys, type, item, language = 'fr') {
  const ids = deviceIds(gladys, type, item.id);
  const names = NAMES[language] ?? NAMES.fr;
  const unit = unitOf(item.currency);
  const money = (key) =>
    feature(names[key], ids[key], CATEGORIES.CURRENCY, TYPES.CURRENCY.DECIMAL, {
      keep_history: true,
      min: -MAX_AMOUNT,
      max: MAX_AMOUNT,
      ...(unit ? { unit } : {}),
    });
  const features = {
    plan: () => [
      money('ready_to_assign'),
      feature(names.age_of_money, ids.age_of_money, CATEGORIES.DURATION, TYPES.DURATION.INTEGER, {
        unit: UNITS.DAYS,
        keep_history: true,
        min: 0,
        max: MAX_DAYS,
      }),
    ],
    account: () => [money('balance')],
    category: () => [money('available'), money('spent'), money('assigned')],
  }[type]();
  const name = {
    plan: () => `YNAB ${item.name}`,
    account: () => item.name,
    category: () => item.label ?? item.name,
  }[type]();
  return {
    name: withCurrency(name, item.currency),
    external_id: ids.device,
    model: MODELS[type],
    should_poll: false,
    params: [],
    features,
  };
}
