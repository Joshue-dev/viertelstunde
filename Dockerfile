# The read-only API, for Render. See render.yaml.
FROM node:24-slim AS build
WORKDIR /repo
RUN npm install --global pnpm@12.18.0
COPY . .
RUN pnpm install --frozen-lockfile --filter "@viertelstunde/api..." \
  && pnpm --filter "@viertelstunde/api..." build \
  && pnpm --filter @viertelstunde/api deploy --legacy --prod --ignore-scripts /app \
  # Prisma's command-line tools come along as a peer dependency. The API never runs them.
  && cd /app/node_modules/.pnpm \
  && rm -rf prisma@* @prisma+dev@* @prisma+studio-core@* @prisma+engines@* @electric-sql* typescript@* effect@*

FROM node:24-slim
ENV NODE_ENV=production
WORKDIR /app
COPY --from=build /app .
USER node
EXPOSE 8080
CMD ["node", "dist/main.js"]
