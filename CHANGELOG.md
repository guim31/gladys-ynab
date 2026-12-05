# Changelog

All notable changes to this integration are documented in this file. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project
uses [semantic versioning](https://semver.org/).

Describe each change under `## [Unreleased]` as you make it. The Release
workflow moves that section under the version it ships, and the section becomes
the notes of the version's GitHub Release.

## [Unreleased]

## [1.0.0] - 2026-12-05

### Added

- YNAB in Gladys, read only, with a personal access token: a device for the budget (Ready to Assign,
  Age of Money), one per open account (balance) and one per visible category of the month (available,
  spent and assigned this month).
- Dashboard widget "YNAB overview": Ready to Assign, balances and categories of the month, each block
  can be hidden.
- Scene triggers "category overspent" and "Ready to Assign negative", fired once per change, even
  across restarts.
- Scene actions reading the balances, and Ready to Assign with the categories, as a sentence.
- "Test the connection" action, budget chosen by name (the last used by default), category groups
  offered in the Discover tab, refresh interval of 15, 30 or 60 minutes within the 200 requests per
  hour of the YNAB API.
- Texts and documentation in English, French, German and Spanish.

[Unreleased]: https://github.com/guim31/gladys-ynab/compare/v1.0.0...HEAD
[1.0.0]: https://github.com/guim31/gladys-ynab/releases/tag/v1.0.0
