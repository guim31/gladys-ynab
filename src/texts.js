// -----------------------------------------------------------------------------
// Texts produced by the container, in the four languages of Gladys (the
// language of the configuration for the feature names and the scene texts, the
// language of the dashboard for the widget), and the number and date formats.
// "Ready to Assign" and "Age of Money" are the words of YNAB in each language.
// -----------------------------------------------------------------------------

export const LOCALES = { en: 'en-GB', fr: 'fr-FR', de: 'de-DE', es: 'es-ES' };
export const LANGS = Object.keys(LOCALES);

/** Thrown by an action: Gladys shows the message, in red, in the user's language. */
export class ActionFailure extends Error {
  constructor(text) {
    super(text.en);
    this.message = text;
  }
}

// Feature names, frozen at creation in Gladys, keyed by feature key (src/devices.js).
export const NAMES = {
  en: {
    ready_to_assign: 'Ready to Assign',
    age_of_money: 'Age of Money',
    balance: 'Balance',
    available: 'Available',
    spent: 'Spent this month',
    assigned: 'Assigned this month',
  },
  fr: {
    ready_to_assign: 'Prêt à affecter',
    age_of_money: "Âge de l'argent",
    balance: 'Solde',
    available: 'Disponible',
    spent: 'Dépensé ce mois-ci',
    assigned: 'Affecté ce mois-ci',
  },
  de: {
    ready_to_assign: 'Bereit zum Zuweisen',
    age_of_money: 'Alter des Geldes',
    balance: 'Kontostand',
    available: 'Verfügbar',
    spent: 'Diesen Monat ausgegeben',
    assigned: 'Diesen Monat zugewiesen',
  },
  es: {
    ready_to_assign: 'Listo para asignar',
    age_of_money: 'Antigüedad del dinero',
    balance: 'Saldo',
    available: 'Disponible',
    spent: 'Gastado este mes',
    assigned: 'Asignado este mes',
  },
};

// Sentences of the scene actions and of the scene triggers. Functions take `p`.
export const PHRASES = {
  en: {
    balance: (p) => `${p.name}: ${p.amount}`,
    noAccount: 'No account added to Gladys.',
    readyToAssign: (p) => `Ready to Assign: ${p.amount}`,
    category: (p) => `${p.name}: ${p.available} available, ${p.spent} spent`,
    noCategory: 'No category added to Gladys.',
    categoryOverspent: (p) => `${p.name} is overspent: ${p.available} available.`,
    readyToAssignNegative: (p) =>
      `Ready to Assign is negative: ${p.amount}. More money is assigned than you have.`,
  },
  fr: {
    balance: (p) => `${p.name} : ${p.amount}`,
    noAccount: 'Aucun compte ajouté à Gladys.',
    readyToAssign: (p) => `Prêt à affecter : ${p.amount}`,
    category: (p) => `${p.name} : ${p.available} disponibles, ${p.spent} dépensés`,
    noCategory: 'Aucune catégorie ajoutée à Gladys.',
    categoryOverspent: (p) => `${p.name} est dans le rouge : ${p.available} disponibles.`,
    readyToAssignNegative: (p) =>
      `Le montant prêt à affecter est négatif : ${p.amount}. Plus d'argent est affecté que vous n'en avez.`,
  },
  de: {
    balance: (p) => `${p.name}: ${p.amount}`,
    noAccount: 'Kein Konto zu Gladys hinzugefügt.',
    readyToAssign: (p) => `Bereit zum Zuweisen: ${p.amount}`,
    category: (p) => `${p.name}: ${p.available} verfügbar, ${p.spent} ausgegeben`,
    noCategory: 'Keine Kategorie zu Gladys hinzugefügt.',
    categoryOverspent: (p) => `${p.name} ist überzogen: ${p.available} verfügbar.`,
    readyToAssignNegative: (p) =>
      `Bereit zum Zuweisen ist negativ: ${p.amount}. Du hast mehr Geld zugewiesen, als du hast.`,
  },
  es: {
    balance: (p) => `${p.name}: ${p.amount}`,
    noAccount: 'Ninguna cuenta añadida a Gladys.',
    readyToAssign: (p) => `Listo para asignar: ${p.amount}`,
    category: (p) => `${p.name}: ${p.available} disponibles, ${p.spent} gastados`,
    noCategory: 'Ninguna categoría añadida a Gladys.',
    categoryOverspent: (p) => `${p.name} está en rojo: ${p.available} disponibles.`,
    readyToAssignNegative: (p) =>
      `Listo para asignar es negativo: ${p.amount}. Ha asignado más dinero del que tiene.`,
  },
};

// Connection status and action messages, keyed by message.
export const STATUS = {
  en: {
    initFailed: 'The integration could not start: see its logs.',
    noToken: 'Enter a personal access token of YNAB.',
    unauthorized: 'YNAB refuses the token: create a new personal access token.',
    forbidden: 'YNAB refuses access: check that your subscription is active.',
    planNotFound: 'No YNAB budget matches the name given: check it, or leave it empty.',
    rateLimited: 'YNAB limits the requests of this token (200 per hour): next try in a while.',
    unreachable: 'YNAB does not answer: the last values are kept.',
    summary: (p) =>
      `Connected to YNAB, budget "${p.plan}": ${p.accounts} open account(s), ${p.categories} category(ies).`,
  },
  fr: {
    initFailed: "L'intégration n'a pas pu démarrer : voir ses journaux.",
    noToken: "Indiquez un jeton d'accès personnel de YNAB.",
    unauthorized: "YNAB refuse le jeton : créez un nouveau jeton d'accès personnel.",
    forbidden: "YNAB refuse l'accès : vérifiez que votre abonnement est actif.",
    planNotFound: 'Aucun budget YNAB ne porte le nom donné : vérifiez-le, ou laissez-le vide.',
    rateLimited:
      'YNAB limite les requêtes de ce jeton (200 par heure) : nouvel essai dans un moment.',
    unreachable: 'YNAB ne répond pas : les dernières valeurs sont gardées.',
    summary: (p) =>
      `Connecté à YNAB, budget « ${p.plan} » : ${p.accounts} compte(s) ouvert(s), ${p.categories} catégorie(s).`,
  },
  de: {
    initFailed: 'Die Integration konnte nicht starten: siehe ihre Protokolle.',
    noToken: 'Gib ein persönliches Zugriffstoken von YNAB an.',
    unauthorized: 'YNAB lehnt das Token ab: erstelle ein neues persönliches Zugriffstoken.',
    forbidden: 'YNAB verweigert den Zugriff: prüfe, ob dein Abo aktiv ist.',
    planNotFound: 'Kein YNAB-Budget trägt den angegebenen Namen: prüfe ihn oder lass ihn leer.',
    rateLimited:
      'YNAB begrenzt die Anfragen dieses Tokens (200 pro Stunde): neuer Versuch in Kürze.',
    unreachable: 'YNAB antwortet nicht: die letzten Werte bleiben erhalten.',
    summary: (p) =>
      `Mit YNAB verbunden, Budget „${p.plan}“: ${p.accounts} offene(s) Konto/Konten, ${p.categories} Kategorie(n).`,
  },
  es: {
    initFailed: 'La integración no pudo iniciarse: consulte sus registros.',
    noToken: 'Indique un token de acceso personal de YNAB.',
    unauthorized: 'YNAB rechaza el token: cree un nuevo token de acceso personal.',
    forbidden: 'YNAB deniega el acceso: compruebe que su suscripción está activa.',
    planNotFound:
      'Ningún presupuesto de YNAB tiene el nombre indicado: compruébelo o déjelo vacío.',
    rateLimited:
      'YNAB limita las solicitudes de este token (200 por hora): nuevo intento dentro de un rato.',
    unreachable: 'YNAB no responde: se conservan los últimos valores.',
    summary: (p) =>
      `Conectado a YNAB, presupuesto «${p.plan}»: ${p.accounts} cuenta(s) abierta(s), ${p.categories} categoría(s).`,
  },
};

/** A STATUS (or PHRASES) entry as a multi-language object. */
export function render(table, key, params = {}) {
  return Object.fromEntries(
    LANGS.map((language) => {
      const entry = table[language][key];
      return [language, typeof entry === 'function' ? entry(params) : entry];
    }),
  );
}

const locale = (language) => LOCALES[language] ?? LOCALES.en;
const ISO_CURRENCY = /^[A-Z]{3}$/;

/** An amount with its currency: "1 234,56 €", "-12.30 CHF". */
export function formatAmount(value, currency, language, decimals = 2) {
  if (value === null || value === undefined) {
    return '–';
  }
  const digits = { minimumFractionDigits: decimals, maximumFractionDigits: decimals };
  if (currency && ISO_CURRENCY.test(currency)) {
    try {
      return new Intl.NumberFormat(locale(language), {
        style: 'currency',
        currency,
        currencyDisplay: 'narrowSymbol',
        ...digits,
      }).format(value);
    } catch {
      // An unknown code falls back on the plain number.
    }
  }
  const number = new Intl.NumberFormat(locale(language), digits).format(value);
  return currency ? `${number} ${currency}` : number;
}

/** Date and time in the time zone of Gladys (TZ): "15/10 17:38". */
export function formatDate(ms, language) {
  return new Intl.DateTimeFormat(locale(language), {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}
