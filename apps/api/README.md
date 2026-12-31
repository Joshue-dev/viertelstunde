# API

A read-only NestJS API on Fastify. It loads stored data, calls the engine and returns the result; it calculates nothing itself.

| Address | Returns |
| --- | --- |
| `/health` | Process status |
| `/openapi.json` | OpenAPI document |
| `/v1/meta` | Display name, disclosures and price credit |
| `/v1/demos/{demo}/contracts` | Contracts |
| `/v1/demos/{demo}/contracts/{contract_id}/statements` | Every statement version |
| `/v1/demos/{demo}/statements/{statement_id}` | Lines, evidence and reconciliation |
| `/v1/demos/{demo}/statements/{statement_id}/intervals` | Every quarter-hour |
| `/v1/demos/{demo}/statements/{statement_id}/change?earlier_statement_id=` | Change attribution and its template explanation |

- **Tenant:** the server maps `{demo}` to a tenant marked `is_demo`. A tenant sent by the client is ignored, and another tenant's record returns 404.
- **Numbers:** money, energy and prices are text. Show `display_eur`; `amount_eur` is exact. Null means unknown, not zero.
- **Notices:** every response with bill data includes the disclosures and the market-price credit.
- **Intervals:** they are not stored. They are recomputed and shown only if the input hash still matches the statement; otherwise the API returns `STATEMENT_NOT_REPRODUCIBLE`.
- **Errors:** `{ "error": { "code", "message", "request_id" } }`, with the codes listed in the OpenAPI document.

Run it with `pnpm --filter @viertelstunde/api start` after a build. It needs `DATABASE_URL` and listens on `PORT`, or 8080.

## Limits and monitoring

- **Rate limit:** 120 requests a minute per visitor, then `429 RATE_LIMITED`. `/health` is exempt. Each running instance counts separately. On Render, the visitor's address comes from `CF-Connecting-IP`, which callers cannot forge there. Elsewhere, only the address of the connection counts.
- **Web visitors:** they all reach the API from the web server's address. The web server names the visitor, and the API believes it only with the same `WEB_PROXY_SECRET`.
- **Sentry:** set `SENTRY_DSN` to report unexpected errors. Only the error type, stack, route, demo and request ID are sent; messages are withheld because they can hold row values. Reports are labelled `development` unless `NODE_ENV` is `production`, as in the Docker image.
