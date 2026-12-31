# Web app

Next.js, Tailwind, shadcn-style components, Recharts and TanStack. It formats what the API returns and calculates no figures.

| Address | Screen |
| --- | --- |
| `/` | Choice of demo household |
| `/demos/{demo}?statement=` | Bill: result, evidence, reasons for the change, lines with sources |
| `/demos/{demo}/intervals?statement=&day=` | Quarter-hours of one day: usage, market price and table |
| `/about`, `/privacy` | About this site and the privacy notice, with the operator's details from `OPERATOR_NAME`, `OPERATOR_ADDRESS` and `OPERATOR_EMAIL` |

- **Solid means proven, hatched means not proven.** Every mark also has a text label.
- **Numbers stay text.** Only drawing positions are converted to JavaScript numbers.
- **API access:** the browser calls `/api/...`, and the server passes GET requests on to `API_URL` (default `http://127.0.0.1:8080`).
- **Sentry:** set `NEXT_PUBLIC_SENTRY_DSN` at build time to report errors. No IP addresses, cookies, headers or click history are sent. Builds outside Vercel report as `development`.
- **Browser tests:** `pnpm e2e` starts its own database, API and web server, with invented prices. Run `pnpm build` first.
