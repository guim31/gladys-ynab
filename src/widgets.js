// -----------------------------------------------------------------------------
// Dashboard widget (manifest `widgets`, Gladys 5.1+): `overview`.
//
// A `status` list: Ready to Assign of the budget (red when negative, green
// when there is money to assign), then the accounts added in Gladys with their
// balance (red when negative). Then the categories added as a `card-list`
// (8 rows at most, the core's cap): the category as title, what was spent this
// month as subtitle, the available amount as a badge, red when overspent,
// orange at zero, green above. The footer gives the time of the reading.
// Names are the ones given in Gladys. Each block has a setting to hide it.
// Budget: 1 status, 1 card-list, 2 texts at most.
// -----------------------------------------------------------------------------

import { WIDGET_COLORS } from '@gladysassistant/integration-sdk';
import { DEVICE_TYPES } from './devices.js';
import { WIDGET_KEY } from './monitor.js';
import { formatAmount, formatDate } from './texts.js';

export const MAX_STATUS_ROWS = 10;
export const MAX_CATEGORIES = 8;
export const TTL_SECONDS = 300;

export const TEXT = {
  waiting: {
    en: 'Waiting for YNAB…',
    fr: 'En attente de YNAB…',
    de: 'Warte auf YNAB…',
    es: 'Esperando a YNAB…',
  },
  empty: {
    en: 'Add devices in Discover',
    fr: 'Ajoutez des appareils',
    de: 'Füge Geräte hinzu',
    es: 'Añada dispositivos',
  },
  unreachable: {
    en: 'YNAB does not answer',
    fr: 'YNAB ne répond pas',
    de: 'YNAB antwortet nicht',
    es: 'YNAB no responde',
  },
  readyToAssign: {
    en: 'Ready to Assign',
    fr: 'Prêt à affecter',
    de: 'Bereit zum Zuweisen',
    es: 'Listo para asignar',
  },
  spent: { en: 'spent', fr: 'dépensé', de: 'ausgegeben', es: 'gastado' },
  assigned: { en: 'Assigned', fr: 'Affecté', de: 'Zugewiesen', es: 'Asignado' },
  readAt: { en: 'Read', fr: 'Lu le', de: 'Gelesen', es: 'Leído' },
  problem: {
    en: 'see the integration',
    fr: "voir l'intégration",
    de: 'siehe Integration',
    es: 'vea la integración',
  },
};

const t = (text, language) => text[language] ?? text.en;
const clip = (text, max) => (text.length <= max ? text : `${text.slice(0, max - 1)}…`);

/** The colour of an available amount: red below zero, orange at zero, green above. */
export function availableColor(available) {
  if (available === null || available === undefined) {
    return WIDGET_COLORS.NEUTRAL;
  }
  if (available < 0) {
    return WIDGET_COLORS.DANGER;
  }
  return available === 0 ? WIDGET_COLORS.WARNING : WIDGET_COLORS.SUCCESS;
}

/** One row of the categories, and its detail panel. */
export function categoryItem(category, language) {
  const money = (value) => formatAmount(value, category.currency, language, category.decimals);
  const colon = language === 'fr' ? ' : ' : ': ';
  return {
    title: clip(category.title, 60),
    subtitle: clip(`${money(category.spent)} ${t(TEXT.spent, language)}`, 60),
    badge: { text: clip(money(category.available), 40), color: availableColor(category.available) },
    description: `${t(TEXT.assigned, language)}${colon}${money(category.assigned)}`,
  };
}

export const WIDGETS = {
  [WIDGET_KEY]: {
    async get(monitor, { language = 'en', settings = {} } = {}) {
      const lang = TEXT.spent[language] ? language : 'en';
      const view = monitor.view();
      if (!view) {
        const text = monitor.problem ? t(TEXT.unreachable, lang) : t(TEXT.waiting, lang);
        return { ttl_seconds: 60, components: [{ type: 'text', variant: 'heading', text }] };
      }
      const plan = view.plans[0];
      const money = (value) => formatAmount(value, plan.currency, lang, plan.decimals);
      const showReady = settings?.show_ready_to_assign !== false;
      const accounts =
        settings?.show_accounts === false ? [] : monitor.created(DEVICE_TYPES.ACCOUNT);
      const categories =
        settings?.show_categories === false ? [] : monitor.created(DEVICE_TYPES.CATEGORY);
      const rows = [];
      if (showReady && plan.readyToAssign !== null) {
        rows.push({
          label: t(TEXT.readyToAssign, lang),
          value: clip(money(plan.readyToAssign), 40),
          icon: 'inbox',
          color:
            plan.readyToAssign < 0
              ? WIDGET_COLORS.DANGER
              : plan.readyToAssign > 0
                ? WIDGET_COLORS.SUCCESS
                : WIDGET_COLORS.NEUTRAL,
        });
      }
      // The core keeps 10 rows of a status list: Ready to Assign takes one.
      for (const account of accounts.slice(0, MAX_STATUS_ROWS - rows.length)) {
        rows.push({
          label: clip(account.title, 40),
          value: clip(money(account.balance), 40),
          icon: 'credit-card',
          color: account.balance < 0 ? WIDGET_COLORS.DANGER : WIDGET_COLORS.NEUTRAL,
        });
      }
      const components = [];
      if (rows.length === 0 && categories.length === 0) {
        components.push({ type: 'text', variant: 'heading', text: t(TEXT.empty, lang) });
      }
      if (rows.length > 0) {
        components.push({ type: 'status', items: rows });
      }
      if (categories.length > 0) {
        components.push({
          type: 'card-list',
          display: 'list',
          items: categories
            .slice(0, MAX_CATEGORIES)
            .map((category) => categoryItem(category, lang)),
        });
      }
      const unreachable =
        monitor.problem === 'unreachable'
          ? ` · ${t(TEXT.unreachable, lang)}`
          : monitor.problem
            ? ` · ${t(TEXT.problem, lang)}`
            : '';
      components.push({
        type: 'text',
        variant: 'caption',
        text: clip(
          `YNAB · ${t(TEXT.readAt, lang)} ${formatDate(monitor.lastSuccessAt, lang)}${unreachable}`,
          80,
        ),
      });
      return { ttl_seconds: TTL_SECONDS, components };
    },
  },
};
