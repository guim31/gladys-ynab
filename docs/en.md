# YNAB

Bring your YNAB budget into Gladys: the balances of your accounts, Ready to Assign, and for each category of
the month what is available, spent and assigned, read from [YNAB](https://www.ynab.com) (You Need A Budget)
through its official API.

The integration only reads: it never writes to YNAB, never creates a transaction. It talks to the YNAB servers
over the internet with a personal access token. Not affiliated with YNAB.

Developed without a YNAB account: feedback welcome. The tests run against a fake YNAB that follows the API
documentation.

## What you get

- One **budget device**: Ready to Assign and Age of Money, with their history.
- One **device per open account** (checking, savings, credit card, tracking accounts…): its balance.
- One **device per category** of the month: Available, Spent this month, Assigned this month.
- A **dashboard widget**: Ready to Assign, the balances of your accounts and the categories of the month,
  coloured by what is available.
- Two **scene triggers**: a category goes into the red, Ready to Assign goes negative.
- Two **scene actions**: read the balances, or Ready to Assign and the categories, as a sentence to send by
  message or have read aloud.

## Requirements

- Gladys Assistant 5.1 or later, with internet access.
- A YNAB subscription (or trial) and a personal access token.

## Configuration

### Creating a personal access token

1. In YNAB on the web, open **Account Settings → Developer Settings**
   ([app.ynab.com/settings/developer](https://app.ynab.com/settings/developer)).
2. Under **Personal Access Tokens**, click **New Token**, enter your password and confirm.
3. Copy the token shown: YNAB shows it only once.

The token gives access to all your budgets: keep it as secret as your password. Revoke it from the same page
to cut the access.

### Settings

| Setting                 | What it does                                                                                       |
| ----------------------- | -------------------------------------------------------------------------------------------------- |
| Personal access token   | The token created above                                                                            |
| Budget                  | Name of the budget to follow (called a "plan" in the API). Empty: the one you used last, then kept |
| Category groups offered | Groups whose categories appear in the Discover tab, separated by commas. Empty: all of them        |
| Refresh interval        | 15 (default), 30 or 60 minutes                                                                     |
| Language of the texts   | Names of the features (at their creation) and sentences of the scenes                              |

Save, then click **Test the connection**: the answer gives the budget read and how many open accounts and
categories it holds. Then open the **Discover** tab and add the devices you want in Gladys. **Only the
devices added are followed**: their states, the widget, the triggers and the actions only cover them.

## Devices

| Device   | Features                                                                     |
| -------- | ---------------------------------------------------------------------------- |
| Budget   | Ready to Assign (negative when more is assigned than you have), Age of Money |
| Account  | Balance (negative for a credit card or a loan)                               |
| Category | Available (negative when overspent), Spent this month, Assigned this month   |

Amounts in euros, dollars or pounds show their unit; another currency is added to the device name
(`Groceries (CHF)`). Closed accounts, hidden categories and the internal category "Inflow: Ready to Assign"
are left out. Two categories of the same name in two groups get their group in the name. A refund larger than
the spending of the month makes "Spent this month" negative. The month is the one of the time zone of Gladys. With the budget setting empty, the budget chosen at the
first reading stays the one followed, even if you then edit another one in YNAB. The category groups only
narrow what the Discover tab offers: a category already added stays followed.

To be warned when a balance falls under a threshold, use the standard trigger of Gladys **"Device state change"**
on the **Balance** of the account, with the condition "less": no need for a trigger of the integration.

## Dashboard widget

**YNAB overview** shows Ready to Assign (green when there is money to assign, red when negative), the accounts
added in Gladys with their balance (red when negative), then the categories added (8 at most) with what was
spent this month and what is available: red when overspent, orange at zero, green above. Tap a category to
see what was assigned. The footer gives the time of the last reading. Three settings hide Ready to Assign,
the accounts or the categories. The names are the ones given in Gladys.

## Scene triggers

- **YNAB: category overspent**: the available amount of a category added in Gladys falls below zero. It fires
  once each time the category goes into the red; covered again, it can fire again. Variables: name of the
  category, available, spent this month, currency and a ready-made sentence.
- **YNAB: Ready to Assign negative**: Ready to Assign of the budget falls below zero (the budget device must
  be added). Variables: Ready to Assign, currency and a sentence.

A category already in the red when it is first read is the starting point and fires nothing. What was seen is
kept in the integration's data: a restart fires nothing twice.

## Scene actions

- **YNAB: read the balances**: the balance of every account added, in one sentence. Outputs: `text`, `count`,
  `total`.
- **YNAB: read the categories**: Ready to Assign, then what is available and spent in every category added.
  Outputs: `text`, `count`, `overspent_count`, `ready_to_assign`.

An action reads YNAB again when the last reading is older than the refresh interval. While YNAB does not
answer, it tells the last values read.

## Scene examples

- **Overspending alert**: trigger "category overspent" on the groceries category; action: send a message with
  `{{triggerEvent.data.text}}`.
- **Money to assign**: trigger "Ready to Assign negative"; action: notify the family on Telegram.
- **Sunday evening brief**: every Sunday at 7 pm, action "read the categories", then have `{{output.text}}`
  read aloud by the speaker of the living room.

## Privacy and data

- The integration reads YNAB and never writes to it.
- The token is stored by Gladys like any secret setting, and only sent to `api.ynab.com`, never written to the
  logs.
- The logs never hold an amount or a name of budget, account or category, even at debug level: only counts
  and identifiers.
- Account and category names become device names, which you can rename. Notes and transactions are never
  read.
- The integration's data volume only keeps which categories were in the red (identifiers, no amount).
- YNAB allows 200 requests per hour per token. A reading costs two requests (accounts, month), the list of
  budgets is read every 6 hours: 8 to 9 requests an hour at 15 minutes. Accounts are read as a delta: only
  what changed since the last reading.

## Troubleshooting

| Message                                | What to do                                                                       |
| -------------------------------------- | -------------------------------------------------------------------------------- |
| YNAB refuses the token                 | The token was revoked or copied partly: create a new one                         |
| YNAB refuses access                    | Your subscription or trial is over: renew it in YNAB                             |
| No YNAB budget matches the name given  | Check the name of the budget in YNAB, or leave the setting empty                 |
| YNAB limits the requests of this token | Another app uses the same token heavily: the integration waits, then reads again |
| YNAB does not answer                   | Check the internet access of Gladys; the YNAB status page tells of an outage     |
| A device has no value                  | Add it in the Discover tab: only the devices added are followed                  |

The logs of the integration (Integrations → YNAB → logs) say what happened; set `LOG_LEVEL=debug` for more
detail.

## Limits

- Read only: no transaction can be created from Gladys.
- One budget at a time (one installation of the integration).
- The values follow the refresh interval: a transaction appears in Gladys at the next reading.
- Developed without a YNAB account: feedback welcome. The client follows the OpenAPI specification of the YNAB
  API (version 1.95), and a real request with a wrong token was checked against `api.ynab.com`.
