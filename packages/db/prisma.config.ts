import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Only migrations connect through this file. Use the role that owns the tables.
  datasource: { url: process.env['MIGRATION_DATABASE_URL'] ?? '' },
});
