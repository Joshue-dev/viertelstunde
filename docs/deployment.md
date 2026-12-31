# Putting the demo online

The web app runs on Vercel, the read-only API on Google Cloud Run, and the data in a managed PostgreSQL database. Nothing here has been run against real accounts yet.

You need accounts for Vercel, Google Cloud and Sentry, the `gcloud` command, Docker, and a managed PostgreSQL 18 database. Choose EU regions for all of them.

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

## 3. API on Cloud Run

Create a random secret that the web server and the API share, for example with `openssl rand -hex 32`. Store three secrets in Secret Manager: `database-url` (`DATABASE_URL` from `.env.production`), `web-proxy-secret` and `sentry-dsn`. Give the service account that runs the API the role **Secret Manager Secret Accessor**.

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

Keep Vercel's system environment variables available to the build. Without `VERCEL_ENV`, errors are labelled `development`.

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
