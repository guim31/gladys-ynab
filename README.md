# YNAB for Gladys Assistant

A [Gladys Assistant](https://gladysassistant.com) integration that brings your [YNAB](https://www.ynab.com)
(You Need A Budget) budget into Gladys: account balances, Ready to Assign, and for each category of the month
what is available, spent and assigned, with scene triggers, scene actions and a dashboard widget.

It only reads: the integration never writes to YNAB. Not affiliated with YNAB.

**Developed without a YNAB account: feedback welcome.** The client follows the OpenAPI specification of the
YNAB API, and the tests run against a fake YNAB built from it; the only request made to the real
`api.ynab.com` so far is one with a wrong token (its 401 is handled).

## Features

- **Devices**: the budget (Ready to Assign, Age of Money), one per open account (balance), one per visible
  category of the month (available, spent this month, assigned this month).
- **Dashboard widget** "YNAB overview": Ready to Assign, the balances of the accounts and the categories of
  the month, coloured by what is available; each block can be hidden.
- **Scene triggers**: a category goes into the red; Ready to Assign goes negative. A balance under a
  threshold is the standard "device state change" trigger of Gladys.
- **Scene actions**: read the balances, or Ready to Assign and the categories, as a sentence to send or read
  aloud.
- Texts in English, French, German and Spanish.

## Requirements

- Gladys Assistant 5.1 or later, with internet access.
- A YNAB subscription (or trial) and a personal access token (YNAB → Account Settings → Developer
  Settings).

## Installation

1. In Gladys, open **Integrations → Install from GitHub** and enter `https://github.com/guim31/gladys-ynab`
   (or install it from the catalog once it is listed).
2. In **Configuration**, paste the personal access token, optionally the name of the budget, then save.
   **Test the connection** checks them.
3. Open the **Discover** tab and add the budget, the accounts and the categories you want: only the devices
   added are followed.

The user guide is in [`docs/en.md`](docs/en.md) ([français](docs/fr.md), [Deutsch](docs/de.md),
[español](docs/es.md)); Gladys links it from the Configuration screen.

## How it works

Every 15 minutes by default (30 or 60 possible), the container reads the official API
`https://api.ynab.com/v1` with the token: `plans/{id}/accounts` as a delta request
(`last_knowledge_of_server`, only what changed is sent back), and `plans/{id}/months/{YYYY-MM-01}` for Ready
to Assign, Age of Money and the categories of the month in the time zone of Gladys. The list of budgets
(`plans`) is read at start and every 6 hours. That is 8 to 9 requests an hour, far under the 200 YNAB allows
per token; after a 429 the integration makes no request until the wait is over (`Retry-After`, else 15
minutes). Amounts arrive in milliunits and are converted with the decimals of the budget's currency.

Only the values that changed are published, and re-sent every 12 hours. Which categories were in the red is
kept under `/data` (identifiers only), so a restart fires nothing twice. Money is private: the logs never hold
an amount, a name or the token, even at debug level.

## Limitations

- Read only; one budget per installation.
- The values follow the refresh interval: a transaction appears at the next reading.
- Developed without a YNAB account: not yet run against a real budget. Feedback welcome.

## Development

```bash
npm ci
npm run format:check && npm run lint && npm test
npx -y github:GladysAssistant/integration-store --skip-image-check .
```

The tests run against the fake Gladys of the SDK and a fake YNAB following the OpenAPI specification 1.95
(`test/fixtures/ynab`: plans, accounts, month and the error bodies of the documentation; delta requests,
wrong token, lapsed subscription and 429 included). See [`CLAUDE.md`](CLAUDE.md) for the rules of the
project.

## Credits

- [YNAB API](https://api.ynab.com) by YNAB: this integration only uses its documented REST API; no code is
  copied from it. YNAB and the YNAB logo are trademarks of YNAB, used here to name the service. The
  cover uses the YNAB logo from
  [Wikimedia Commons](https://commons.wikimedia.org/wiki/File:YNAB_blurple_logo.svg) (public domain),
  in white on the YNAB blurple.
- Built on the [Gladys integration SDK](https://github.com/GladysAssistant/integration-sdk-js) and the
  official JavaScript template.

## License

[Apache 2.0](LICENSE).
