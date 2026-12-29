# Statement Calendar

Statement Calendar is a small local-first web app for tracking when bank, credit-card and investment statements are expected, likely available, confirmed, uploaded and imported.

It is intentionally generic: the repository contains **fictional demo data only** and can be cloned and adapted for a person, household or small finance workflow.

## What it does

- Month calendar with expected and actual statement release occurrences.
- User-selectable **as-of date**.
- Rule-based future statement prediction.
- **Needs Attention** queue for likely, confirmed and overdue manual items.
- Filters for owner, institution, account, status and cadence.
- Statement detail panel with expected vs actual release dates.
- Account timeline showing statement history and missing cycles.
- Dashboard cards for:
  - Expected soon
  - Likely available
  - Confirmed
  - Waiting for upload
  - Imported
  - Missing / gaps
- Browser-local status overrides with JSON export.

## Privacy model

This is a public example repository.

The committed data must remain fictional. Do not commit:

- real names;
- real account numbers or real account suffixes;
- balances;
- transactions;
- addresses;
- real statement PDFs;
- identifying statement cycles;
- credentials, secrets, API keys or tokens.

For real use, copy or fork the project into a **private repository** and keep the public repository as a sanitized demo.

## Demo data

The example configuration uses fictional identities and institutions such as:

- Alex
- Taylor
- Demo Bank
- Demo Credit Union
- Demo Brokerage

The demo suffixes and statement dates are invented for this project.

## Run locally

No build step is required.

You can open `index.html` directly, or serve the directory:

```bash
python3 -m http.server 8080
```

Then open:

```text
http://localhost:8080
```

## Tests

Node.js is only used for the dependency-free test suite.

```bash
npm test
```

The tests cover the prediction engine and a basic public-demo privacy guard.

No GitHub Actions workflow is required.

## Data model

Edit:

```text
data/statements.js
```

### Account

Each account defines:

```js
{
  id: "demo-chequing",
  owner: "alex",
  institution: "Demo Bank",
  name: "Everyday Chequing",
  suffix: "1234",
  cadence: "monthly",
  confidence: "high",
  rule: {
    type: "calendarMonth",
    releaseDay: 2,
    toleranceDays: 3
  },
  notes: "Demo calendar-month account."
}
```

Supported cadence values in the demo:

- `monthly`
- `quarterly`
- `irregular`
- any text of your own, such as `every 28 days`, with the rule `everyDays`

### Statement

Known statements use:

```js
{
  id: "demo-chequing-2026-09",
  accountId: "demo-chequing",
  periodStart: "2026-09-01",
  periodEnd: "2026-09-30",
  expectedReleaseDate: "2026-10-02",
  actualReleaseDate: "2026-10-02",
  status: "uploaded",
  source: "demo statement record",
  notes: "Optional note"
}
```

## Status model

- `expected` — expected release date is still in the future.
- `likely` — expected release date has passed and no stronger evidence is recorded.
- `confirmed` — a notification or other evidence confirms availability.
- `uploaded` — the source PDF has been obtained.
- `imported` — the statement has been processed/imported.
- `manual` — the statement cycle is not reliable enough for automatic prediction.

## Prediction engine

Prediction logic lives in `engine.js`, separate from the browser UI.

Supported rules:

### Calendar month

```js
rule: {
  type: "calendarMonth",
  releaseDay: 2,
  toleranceDays: 3
}
```

A calendar-month statement covers the first through last day of a month and is expected on a configured day in the following month.

### Fixed range

```js
rule: {
  type: "fixedRange",
  startDay: 9,
  endDay: 8,
  releaseDay: 9,
  toleranceDays: 2
}
```

Useful for credit cards with a recurring billing-cycle closing day.

### Quarterly

```js
rule: {
  type: "quarterly",
  quarterEndMonths: [3, 6, 9, 12],
  releaseMonthOffset: 1,
  releaseDay: 3,
  toleranceDays: 5
}
```

### Every N days

```js
rule: {
  type: "everyDays",
  cycleDays: 28,
  closingDate: "2026-08-11",
  releaseAfterDays: 1,
  toleranceDays: 5
}
```

For a bank that closes every so many days instead of once a month: every 28 days makes 13 statements a year. `closingDate` is any one known closing date; all others are counted from it, back and forth. Where the period is not known, give one known `releaseDate` instead. `cycleDays` is a whole number from 14. The page stops with an error when one of them is missing, because the account would otherwise show no gaps at all.

### Release day only

Use when the release day is predictable but the precise statement period is not.

### Manual

```js
rule: { type: "manual" }
```

Use this instead of inventing a pattern when the cycle is uncertain.

## Gap detection

A statement of a monthly, quarterly or `everyDays` account becomes a **missing / gap** candidate when:

1. its expected release date has passed;
2. the configured `toleranceDays` has also elapsed; and
3. no record of that cycle shows that the statement came.

A record shows it with the status `confirmed`, `uploaded` or `imported`, or with an `actualReleaseDate` up to the as-of date. A release date before the end of the period is no proof; where no period is known, the same holds for one more than five days before the expected date. A record that is only `expected` or `likely` shows nothing. A `manual` record is not a gap but becomes overdue.

Every record counts for one cycle at most: the nearest by its own period end, or by release date where a period end is missing. So a very late statement, or a second copy of an old one, never covers the next cycle.

An awaited record and a received one of the same cycle are the same statement when they have the same period end or the same expected date. If neither agrees, the awaited one stays a gap, and a note on it names the other: set a status there if they are the same.

A recorded statement replaces the prediction when it is at most five days away from it: by period end when both have one, otherwise by release date. The release date is `expectedReleaseDate`; `actualReleaseDate` counts only when no expected date is entered, because a very late release would otherwise stand in for the next cycle. So enter the date the rule gives as the expected one and the real date as the actual one. Closing and release days move by a few days around weekends and holidays, and cycles are at least 14 days apart, so a neighbouring cycle is never taken. If two records are that close, the nearest one replaces the prediction and the other stays visible. `toleranceDays` is something else: how late a release may be before it counts as a gap.

Prediction starts with the first recorded statement of an account. Older cycles were never tracked, so they are not shown as gaps. An account without any recorded statement is predicted for the whole window, so enter its latest known statement first.

A 28-day cycle is also recognised under a rule that goes by the month or quarter, where its missing statements would be lost among false gaps. When at least four received statements, at least half of all and four of the latest five, lie 28 days apart (one day more or less) and the rule fits fewer of them, the dates are counted from those statements instead. Where no period end is entered and the real release dates could just be late ones of a monthly bank, it takes seven statements and three quarters of all. The timeline names the rule in use, and every such prediction carries a note. Setting `everyDays` yourself works from the first statement.

Limits to know. In the last three, the received statement carries a note in its details and in the timeline:

- Under a monthly rule a 28-day cycle needs four received statements to be recognised, or seven without period ends. Until then a missing one shows as a gap, but its date can be weeks off and there can be false gaps beside it; where the expected dates were taken from the monthly rule it can also stay without a gap. Cycles of any other number of days are not recognised: set `everyDays` for them. Under a monthly rule a missing statement of a 14-day bank can stay without a gap.
- A status set on a predicted statement belongs to its date. When a 28-day cycle is recognised the dates move, so a gap that was already settled can come back under a new date: set its status again.
- An account has one rule for its whole history. If the closing day moves by more than five days, or a bank changes from months to 28 days or back, older statements no longer match and their cycles show as gaps.
- An extra statement within five days of a missing regular one stands in for it, unless the regular one is entered as `expected`. With the period end or expected date of the rule it cannot be told apart and carries no note.
- With a release-day rule, a statement whose period ended before an earlier release day counts for no cycle, because it may be an old one. If a bank always releases more than a month after the period, leave out `periodEnd`.

This keeps gap detection rule-driven instead of hardcoding every future month.

## Local overrides

Click a statement and locally mark it as:

- confirmed;
- uploaded;
- imported;
- manual.

Overrides are stored only in browser `localStorage`.

Use **Export local statuses** to download the override JSON.

## Customizing the app

A typical private adaptation only needs to change:

1. `owners` in `data/statements.js`;
2. account definitions and rules;
3. known statement history.

The UI and prediction engine should not need account-specific hardcoding.

## Project structure

```text
.
├── index.html
├── app.js
├── engine.js
├── styles.css
├── data/
│   └── statements.js
├── tests/
│   ├── engine.test.js
│   └── privacy.test.js
├── package.json
└── LICENSE
```

## Design principles

- Local-first.
- No framework or build dependency for the app.
- Rules instead of manually entering every future statement.
- Conservative predictions.
- Explicit confidence and source information.
- Public demo data stays fictional.
- Real financial data belongs in a private environment.

## License

MIT
