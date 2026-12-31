# CLAUDE.md

Instructions for AI coding assistants working on Viertelstunde. Follow them in every session. If a request conflicts with this file, say so before writing code.

`DECISION TO CONFIRM` marks a conservative default that the owner has not approved yet. Build to the default. Do not change it silently.

## 1. Purpose and scope

Viertelstunde explains a dynamic electricity bill and shows which quarter-hours it cannot prove. It:

- recomputes the bill for each 15-minute interval
- attributes the change between two periods to usage, market price, timing, fees and taxes
- reconciles the recomputed total against the invoice and shows the unexplained difference
- tracks proof status for each reading: `final`, `preliminary` or `missing`

**Out of scope. Do not build, stub or suggest in the UI:**

- real customer data or live meter connections
- payments
- price forecasting, device control or trading
- a general chatbot
- official market messaging
- any claim that a bill is legally correct

"Viertelstunde" is a working title. Keep the display name in one configuration value.

## 2. Locked stack

| Part | Use |
| --- | --- |
| Language | TypeScript throughout, `strict` mode |
| API | NestJS REST with OpenAPI |
| Frontend | Next.js, Tailwind, shadcn/ui, Recharts |
| Data fetching | TanStack Query and TanStack Table |
| Database | PostgreSQL with Prisma; raw SQL only for interval queries |
| Jobs | pg-boss |
| Decimals | decimal.js |
| Sign-in | Open read-only demo; magic link for editing; hashed API keys |
| Hosting | Vercel for web; Docker on Render; managed PostgreSQL on Neon |
| Tests and monitoring | Vitest, Playwright, GitHub Actions, Sentry |

- Express and FastAPI are not used. Do not add them, a Python service or Redis.
- Ask before adding a production dependency that overlaps with this table.

## 3. Architecture rules

Data flows one way: import jobs → PostgreSQL → calculation engine → explanation API → web app.

- **Engine:** a plain TypeScript package. It must not import NestJS, Next.js or Prisma, and must not access the database, network, clock, environment or LLM. Pass everything in as arguments, including `as_of`.
- **Engine output:** the same inputs always give the same result. Every bill figure shown to a user comes from the engine.
- **API:** loads inputs, calls the engine, stores statements. Put no calculation logic in controllers, SQL or React components.
- **Web app:** formats values it receives. It never recalculates them.
- **Adapters:** translate external formats into core types at the edge. External field names must not appear in the engine.

### Numbers and time

- Use decimal.js for all money, energy and price values. JavaScript `number` is forbidden for them, including in tests, seeds and chart totals.
- Store these values as PostgreSQL `numeric`. Send them as strings in JSON. Construct decimals from strings.
- A chart library may receive a `number` for drawing position only. Labels and tooltips use the decimal value.
- Name units in fields, such as `usage_kwh` and `eur_per_mwh`. Convert units in one engine function.
- Round only at the output boundary, never in intermediate steps.
- Store interval starts in UTC. Derive billing days in `Europe/Berlin`. A day has 92, 96 or 100 intervals; never assume 96.

### Immutable statements

- Never update or delete a statement, its lines or its explanation.
- A correction creates a new statement version. Earlier versions stay readable.
- Each statement stores its version, `as_of` and `input_hash`. The hash covers all inputs and the engine version.

## 4. Multi-tenancy

The MVP serves several companies from one codebase. Tenant scoping starts with the first migration.

**DECISION TO CONFIRM: isolation mechanism.** Default: a `tenant_id` column on every core table except `market_price`, enforced by Prisma queries that always filter on the tenant from the request context. PostgreSQL row-level security is a second layer, to be confirmed before production use.

- `tenant_id` is required on contracts, tariff versions, meter readings, invoices, statements, statement lines and explanations.
- Include `tenant_id` in unique constraints, and in foreign keys between core tables.
- Resolve the tenant on the server from the session, API key or demo-route mapping. Never trust a tenant ID from a request body, query string or client header.
- Access core tables only through the tenant-scoped data layer. It must fail when no tenant is set.
- Raw SQL bypasses that layer. Every raw query takes `tenant_id` as a bound parameter and has its own isolation test.
- Return 404, not 403, for a record that belongs to another tenant.
- Every pg-boss payload that touches tenant data carries `tenant_id`. The worker rejects a job without it, sets the tenant context before any query, and checks that referenced records belong to that tenant.
- Every cache key, deduplication key and stored file path for tenant data includes `tenant_id`.
- `market_price` is the one shared table: public data, unique on zone and interval start. Only the price import job writes to it, and that job needs no tenant. It must never hold tenant data.

### Company-specific behaviour

- Configure it per tenant. Never write `if (tenant === "company-a")` or similar in shared code.
- The first per-tenant adapter is for one supplier's format. Ask the owner which one. Build it from public documentation, and do not call that supplier's live API without permission.
- This repository is public. Never write the names of planned demo companies in code, documents or commit messages. Ask the owner for them.
- Demos for specific companies are configuration and adapters on the shared core. Never fork the codebase.
- One planned company demo needs weather-adjusted heating comparison, which the bill engine does not cover. Treat it as a small separate module, built only if the company replies.

## 5. Calculation rules

### Interval pricing

- Energy cost = usage × the market price valid for that interval. Negative prices are valid.
- Fees and taxes are separate components. Never fold them into the price.
- Tariff versions are never overwritten. Select them by validity date. Each stores a `source_url`.
- If a required price or tariff version is absent, return a typed error. Never substitute zero or the nearest value.

### Reconciliation

- Compare the recomputed total with the invoice and always show the unexplained difference, including when it is zero.
- Never adjust a component to make a bill reconcile.
- **DECISION TO CONFIRM: sign.** Default: difference = invoice total − recomputed total.

### Change attribution

For the energy part, `0` is the earlier period and `1` the later. `Q` is usage, `P` is the plain average market price, and `w` is the market price weighted by usage.

```text
Q1·w1 − Q0·w0 = (Q1 − Q0)·w0                  usage
              + Q1·(P1 − P0)                  market price
              + Q1·[(w1 − P1) − (w0 − P0)]    timing
```

Total change = usage + market price + timing + change in fees + change in taxes.

- **The components must sum exactly to the total change**, both in stored values and in the rounded values shown.
- `w` involves division, so rounding can break the sum. Take the energy change from the interval costs, compute usage and market price, then set timing to the remainder. Also compute timing from its formula, and fail if the two differ beyond a named tolerance.
- If displayed components do not add up after rounding, assign the leftover cents by one documented, deterministic rule.
- If usage in a period is zero, `w` is undefined. Return a typed "not attributable" result.
- Use the split order above: usage at the earlier weighted price, then market price and timing at the later usage.
- Every explanation must disclose that the split order is a convention. This applies to the UI, API and generated text.

## 6. Data and evidence rules

- Meter readings are append-only. No updates and no deletes, including in repair scripts. Enforce this with database permissions or triggers.
- A corrected reading is a new row with a later `recorded_at`. For a given `as_of`, use the latest row recorded at or before it.
- Imports are safe to repeat. Handle duplicate and out-of-order readings.
- Every figure carries its evidence status: `final`, `preliminary` or `missing`. An aggregate shows how much of it rests on each.
- A missing reading is not zero usage. Report the gap; do not estimate it.
- Do not present a total or attribution with missing intervals as complete.
- Show evidence status with text or pattern, never colour alone.
- Label synthetic data as synthetic in the database, UI, API responses, logs, exports and explanations. Carry the flag from the inputs; do not infer it later.
- Cover two grid operators, entered by hand from their official price sheets.
- German day-ahead prices come from the Energy-Charts API. If it does not answer, use the chart data from SMARD.de, the original publisher. Never mix both in one import. Show the credit "Bundesnetzagentur | SMARD.de" wherever they appear.
- Never put real customer data in seeds, fixtures, logs or prompts.

## 7. AI boundary

The LLM only verbalizes precomputed facts. It never calculates, estimates, compares or fills a gap.

1. The engine produces structured facts, including the display form of each permitted number.
2. The LLM returns structured text from those facts only.
3. The number-check validator extracts every number from the text and confirms that each traces to computed engine output.
4. If validation passes, store the text with its facts and check result. If it fails, use the fixed template.

- No number in generated text may reach a user before the validator confirms it. Do not stream unvalidated text.
- The validator covers amounts, percentages, dates, times, counts, signs, units, German and English number formats, and numbers written as words. If it cannot parse one, validation fails.
- Matching the value alone is not enough. The unit and sign must match too.
- An LLM timeout, error or invalid response also uses the fixed template.
- The validator and fallback are required. Do not merge an LLM call without both.
- Generated text must keep the evidence status, synthetic label and split-order disclosure.
- Send facts for one tenant and one statement per call.

## 8. Tests

These tests are required. Do not skip, weaken or delete one to make a change pass.

| Area | Must prove |
| --- | --- |
| Interval pricing | Hand-worked examples match; covers negative prices, tariff changes mid-period, and 92- and 100-interval days |
| Reconciliation | Exact match, positive difference and negative difference are all reported correctly |
| Attribution | Components sum exactly to the total, before and after rounding; covers zero usage and property-based cases |
| Correction replay | A late reading creates a new statement version and leaves the old one unchanged; repeated and out-of-order corrections are safe |
| Tenant isolation | A query or job for tenant A never returns or mutates tenant B data; covers API, raw SQL, caches and pg-boss |
| Evidence | Missing readings are never treated as zero; status and synthetic labels reach the API and UI |
| AI boundary | Invented, altered, wrong-unit and spelled-out numbers are rejected; the fallback appears |

- Use at least two tenants with overlapping data in every isolation test.
- Test database rules against real PostgreSQL, not mocks.
- Keep live LLM and market-price calls out of CI. Use recorded fixtures.
- Fix a bug by first adding a test that fails because of it.

## 9. Definition of done

A change is done only when all of these are true:

- [ ] Types, lint, tests and build pass. Report any check you could not run.
- [ ] New behaviour and failure cases have tests.
- [ ] Errors are typed and handled. None are swallowed, and no partial statement is saved.
- [ ] API errors have a stable code and a safe message, with no stack trace or other tenant's data.
- [ ] Logs include tenant and statement or job IDs, and exclude secrets.
- [ ] External calls have timeouts and limited retries. Retried jobs do not create duplicates.
- [ ] Schema changes include a migration that preserves append-only and immutable records.
- [ ] OpenAPI, the README and this file are updated where the change affects them.
- [ ] Changes to calculation rules include a hand-worked example and a new engine version.
- [ ] UI changes work by keyboard and have loading, empty and error states.

## 10. Disclosures

Keep these visible in the demo and README, and available through the API:

- Meter readings are synthetic.
- Only selected grid operators are covered.
- Tax rules are simplified.
- No supplier has validated the results.
- Viertelstunde is independent and not affiliated with any company named.

On company-specific pages, write names in plain text. Do not use logos or brand styling. Keep the pages out of search engines. Never claim time savings, cost savings or other business impact that has not been measured.

## 11. Roadmap

**Target: a public demo at the end of week 2.** It contains interval pricing, reconciliation, change attribution, evidence status, and the statement and interval screens, with two scenarios. Explanations use the fixed template.

After the demo, build in this order:

1. Correction replay, with the third and fourth scenarios
2. Explanation API
3. Adapters, starting with the first supplier's format
4. AI wording, with the validator

- Do not build a later stage early. If a task needs one, explain why and ask.
- Append-only readings, immutable statements and tenant scoping are foundations, not later stages. Include them from the start.
- If time runs short, cut AI wording first, then the third and fourth scenarios. Never cut calculation or tenant-isolation tests.

## 12. Open decisions

| DECISION TO CONFIRM | Conservative default |
| --- | --- |
| Tenant isolation mechanism | `tenant_id` on every core table except `market_price`, enforced by tenant-filtered Prisma queries |
| Row-level security | Add as defence in depth; confirm before production use. The app role must not own the tables or bypass the policies |
| Rounding | Full precision internally; half-up to cents for display; leftover cents go to the largest component by absolute value. Exception, decided below: the displayed total change |
| Reconciliation sign and tolerance | Invoice − recomputed; within €0.01 counts as reconciled, but the difference is still shown |
| Comparing periods with missing readings | Show the known part and mark the attribution incomplete |

When the owner confirms a decision, update the rule, remove its marker and record the date below.

**Decided 2026-12-29, following the MVP plan:**

- Attribution split order: usage, market price, timing. It is still disclosed as a convention.
- Market prices: one shared table, unique on zone and interval start.
- Grid operators: two, entered by hand.
- Demo access: open and read-only, magic link for editing, hashed API keys.

**Decided 2026-12-30:**

- Displayed total change = displayed later total − displayed earlier total, so it matches the two bills on screen. The exact change is still stored. Leftover cents follow the rounding rule above.
- Standing charges: monthly rate × days ÷ days in that month; yearly rate × days ÷ 365, or 366 in a leap year.
- VAT applies to energy, fees and per-kWh taxes together, and counts as taxes in the attribution.
- Grid operators: Stromnetz Berlin and SWM Infrastruktur (Munich).
- Levies and the concession fee count as fees. Only electricity tax and VAT count as taxes.
- Market prices: SMARD.de is the fallback when Energy-Charts does not answer. A wrong or incomplete answer is an error and does not trigger the fallback.
- Demo scenarios, both September to October 2026: Berlin is complete and reconciles; Munich has preliminary and missing readings and invoices that do not match.

**Decided 2026-12-31:**

- Hosting: the API runs on Render's free plan instead of Google Cloud Run, which needs a payment card. The database is on Neon. Both are in Frankfurt.
