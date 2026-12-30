import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import { Client } from 'pg';

/** Test only: a real PostgreSQL with the real migrations and one login per role. */
export interface TestDatabaseUrls {
  admin: string;
  app: string;
  price_import: string;
}

/** Runs the Prisma CLI against a test database. Rejects on a non-zero exit code. */
export async function runPrisma(adminUrl: string, args: string[]): Promise<void> {
  const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
  const prismaRoot = dirname(createRequire(import.meta.url).resolve('prisma/package.json'));
  await promisify(execFile)(process.execPath, [join(prismaRoot, 'build/index.js'), ...args], {
    cwd: packageRoot,
    env: { ...process.env, MIGRATION_DATABASE_URL: adminUrl },
  });
}

export async function startTestDatabase(): Promise<{
  urls: TestDatabaseUrls;
  stop: () => Promise<void>;
}> {
  const container = await new PostgreSqlContainer('postgres:18-alpine').start();
  const as = (user: string) => {
    const url = new URL(container.getConnectionUri());
    url.username = user;
    url.password = 'test';
    return url.toString();
  };

  // Hosted PostgreSQL gives no superuser, so the tables belong to an ordinary owner here too.
  const superuser = new Client({ connectionString: container.getConnectionUri() });
  await superuser.connect();
  await superuser.query(`
    CREATE USER owner_login PASSWORD 'test' CREATEROLE CREATEDB;
    ALTER DATABASE "${container.getDatabase()}" OWNER TO owner_login;`);
  await superuser.end();

  const admin = as('owner_login');
  await runPrisma(admin, ['migrate', 'deploy']);

  const client = new Client({ connectionString: admin });
  await client.connect();
  await client.query(`
    CREATE USER app_login PASSWORD 'test' IN ROLE viertelstunde_app;
    CREATE USER price_login PASSWORD 'test' IN ROLE viertelstunde_price_import;`);
  await client.end();

  return {
    urls: { admin, app: as('app_login'), price_import: as('price_login') },
    stop: async () => {
      await container.stop();
    },
  };
}
