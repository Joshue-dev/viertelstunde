# Putting the demo online

The web app runs on Vercel, the read-only API on Google Cloud Run, and the data in a managed PostgreSQL database. Nothing here has been run against real accounts yet.

You need accounts for Vercel, Google Cloud and Sentry, the `gcloud` command, Docker, and a managed PostgreSQL 18 database. Choose EU regions for all of them.

## 1. Database

The table owner needs `CREATEROLE`, but no superuser rights.

1. Create `.env.production` in the project folder. Git ignores it. Use the same names as in `.env.example`, without `JOBS_DATABASE_URL`, with long random passwords and TLS (`?sslmode=verify-full`).
2. Create the tables and roles from your computer:

   ```bash
   pnpm build
   node --env-file=.env.production packages/db/node_modules/prisma/build/index.js migrate deploy --config packages/db/prisma.config.ts
   ```

3. As the owner, create the two logins. The passwords must match `.env.production`:

   ```sql
   CREATE USER app_login PASSWORD '...' IN ROLE viertelstunde_app;
   CREATE USER price_login PASSWORD '...' IN ROLE viertelstunde_price_import;
   ```

4. Load the demo. Prices and tariffs cannot be edited afterwards:

   ```bash
   node --env-file=.env.production packages/demo/dist/cli.js
   ```

The owner and price logins stay on your computer. The API gets only `app_login`.

## 2. Sentry

Create one project for the API and one for the web app, in the EU region. Turn on **Prevent Storing of IP Addresses** in both. The code sends no addresses, but Sentry can see where a report comes from.

## 3. API on Cloud Run

Create a random secret that the web server and the API share, for example with `openssl rand -hex 32`. Store three secrets in Secret Manager: `database-url` (the `app_login` address), `web-proxy-secret` and `sentry-dsn`. Give the service account that runs the API the role **Secret Manager Secret Accessor**.

```bash
REGION=europe-west3
IMAGE=$REGION-docker.pkg.dev/YOUR_PROJECT/viertelstunde/api:$(git rev-parse --short HEAD)

gcloud artifacts repositories create viertelstunde --repository-format=docker --location=$REGION   # first time only
gcloud auth configure-docker $REGION-docker.pkg.dev                                               # first time only
docker build --platform linux/amd64 --tag $IMAGE .
docker push $IMAGE
gcloud run deploy viertelstunde-api --image $IMAGE --region $REGION --allow-unauthenticated \
  --memory 512Mi --max-instances 2 \
  --set-secrets DATABASE_URL=database-url:latest,WEB_PROXY_SECRET=web-proxy-secret:latest,SENTRY_DSN=sentry-dsn:latest
```

`--max-instances 2` caps the cost, the database connections (10 per instance) and the rate limit, which counts per instance.

## 4. Web app on Vercel

Import the repository and set **Root Directory** to `apps/web`. [vercel.json](../apps/web/vercel.json) sets the rest. Add these environment variables:

| Name | Value |
| --- | --- |
| `API_URL` | Address of the Cloud Run service, without a slash at the end |
| `WEB_PROXY_SECRET` | The same secret as the API |
| `NEXT_PUBLIC_SENTRY_DSN` | DSN of the web project |

Never give a secret a name that starts with `NEXT_PUBLIC_`. Those values are sent to the browser.

## 5. Check it

- Open both demos and the quarter-hour screen.
- Call the API directly 130 times within a minute. The last answers must be `429`.
- Repeat that with an invented `X-Forwarded-For` header that changes each time. The limit must still apply. If it does not, stop: the API would be trusting the wrong address.
- While the direct calls are blocked, the web app must still work.

## Not included

- The import worker and scheduled imports. The demo data covers fixed months, so nothing needs importing.
- Readable browser stack traces in Sentry. That needs source map upload and an extra token.
- A legal notice (Impressum) and a privacy notice. Check which ones you need before the address is public.
