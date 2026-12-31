# Putting the demo online

The web app runs on Vercel, the read-only API on Render, and the data in a PostgreSQL database on Neon. The demo went live this way on 31 December 2026.

You need accounts for Vercel, Render, Neon and Sentry. Choose EU regions for all of them. The free plans of Render and Neon need no payment card.

## 1. Database

The table owner needs `CREATEROLE`, but no superuser rights.

1. Create `.env.production` in the project folder with one line, the owner's address from your provider. Git ignores the file. If the provider offers a pooled and a direct address, use the direct one:

   ```
   MIGRATION_DATABASE_URL=postgresql://...
   ```

2. Create the tables, the roles and the two logins. The script generates the passwords, requires a verified TLS connection and adds the other addresses to `.env.production`:

   ```bash
   pnpm build
   pnpm hosted:setup
   ```

3. Load the demo. Prices and tariffs cannot be edited afterwards:

   ```bash
   pnpm hosted:seed
   ```

The owner and price logins stay on your computer. The API gets only `app_login`.

## 2. Sentry

Create one project for the API and one for the web app, in the EU region. Turn on **Prevent Storing of IP Addresses** in both. The code sends no addresses, but Sentry can see where a report comes from.

Sentry also works out a country and city from the connection. Under **Security & Privacy**, add this advanced data scrubbing rule to both projects: `[Remove] [Anything] from [$user.geo]`.

## 3. API on Render

[render.yaml](../render.yaml) describes the service: the Docker image, the free plan, Frankfurt and the health check.

1. In Render, choose **New > Blueprint** and connect this repository.
2. Enter the two values Render asks for: `DATABASE_URL` from `.env.production`, and `SENTRY_DSN`, the DSN of the API project. Never use the owner's address here.
3. Apply the blueprint. Render generates `WEB_PROXY_SECRET` itself. Copy it from the service's **Environment** page for the next step.

Render deploys each new commit on `main` once its CI checks pass.

The free plan has limits:

- The API sleeps after 15 minutes without traffic and takes about a minute to wake. The web app waits and says so.
- One workspace gets 750 running hours a month, enough for one service that never sleeps.

## 4. Web app on Vercel

Import the repository and set **Root Directory** to `apps/web`. [vercel.json](../apps/web/vercel.json) sets the rest. Add these environment variables:

| Name | Value |
| --- | --- |
| `API_URL` | Address of the Render service, without a slash at the end |
| `WEB_PROXY_SECRET` | The same secret as the API |
| `NEXT_PUBLIC_SENTRY_DSN` | DSN of the web project |
| `OPERATOR_NAME` | Full name of the person who runs the site |
| `OPERATOR_ADDRESS` | Town and country. For several lines, separate them with a vertical bar |
| `OPERATOR_EMAIL` | Contact address |

The last three appear on the pages **About this site** and **Privacy notice**. They are not in the code, because the repository is public. A production build stops if one is missing.

Keep Vercel's system environment variables available to the build. Without `VERCEL_ENV`, errors are labelled `development`.

Never give a secret a name that starts with `NEXT_PUBLIC_`. Those values are sent to the browser.

## 5. Check it

- Open both demos and the quarter-hour screen.
- Call the API directly 130 times within a minute. The last answers must be `429`.
- Repeat that with invented `X-Forwarded-For` and `CF-Connecting-IP` headers that change each time. The limit must still apply. If it does not, stop: the API would be trusting the wrong address.
- While the direct calls are blocked, the web app must still work from another network. From the same one it is blocked too, because both count the same visitor.

## Not included

- The import worker and scheduled imports. The demo data covers fixed months, so nothing needs importing.
- Readable browser stack traces in Sentry. That needs source map upload and an extra token.
- A German legal notice (Impressum). The owner chose to show only a town and country. If section 5 DDG applies to the site, it needs the full postal address.
- Legal advice. Have the privacy notice checked, and update it when a provider or the data sent changes.
