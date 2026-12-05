// -----------------------------------------------------------------------------
// Integration configuration: defaults (they mirror the `default` values of the
// manifest `config_schema`, see test/manifest.test.js) and normalization, so
// the rest of the code never deals with strings, blanks or `undefined`.
//
// Select values are strings in the manifest (stored by Gladys as typed); the
// normalized config holds numbers.
// -----------------------------------------------------------------------------

export const LANGUAGES = ['en', 'fr', 'de', 'es'];

// Minutes between two readings. YNAB allows 200 requests per hour and per
// token; a cycle costs two (accounts, month), so 15 minutes spends 8 an hour
// and leaves the rest to the other apps of the same token.
export const REFRESH_INTERVALS = ['15', '30', '60'];

export const DEFAULT_CONFIG = {
  token: '',
  plan: '',
  category_groups: '',
  refresh_interval: '15',
  language: 'fr',
};

/** A comma or semicolon separated list, trimmed, compared without case. */
export function parseList(text) {
  return String(text ?? '')
    .split(/[,;\n]/)
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
}

const pick = (value, allowed, fallback) =>
  allowed.includes(String(value)) ? Number(value) : Number(fallback);

/**
 * @param {Record<string, unknown>} raw the configuration returned by the SDK
 */
export function normalizeConfig(raw = {}) {
  const source = raw && typeof raw === 'object' ? raw : {};
  return {
    // A token pasted with "Bearer " in front still works.
    token: String(source.token ?? '')
      .trim()
      .replace(/^bearer\s+/i, ''),
    // Empty: the plan last used in YNAB.
    plan: String(source.plan ?? '').trim(),
    categoryGroups: parseList(source.category_groups),
    refreshMinutes: pick(
      source.refresh_interval,
      REFRESH_INTERVALS,
      DEFAULT_CONFIG.refresh_interval,
    ),
    language: LANGUAGES.includes(source.language) ? source.language : DEFAULT_CONFIG.language,
  };
}
