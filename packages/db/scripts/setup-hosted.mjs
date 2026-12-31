// Prepares a new hosted database: tables, roles and one login per role.
// Usage: node setup-hosted.mjs <env file>. The file must hold MIGRATION_DATABASE_URL, the
// owner's address. The script adds the other two addresses to it and prints no secrets.
import { execFileSync } from 'node:child_process';
import console from 'node:console';
import { randomBytes } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import process from 'node:process';
import { fileURLToPath, URL } from 'node:url';
import { parseEnv } from 'node:util';
import pg from 'pg';

const LOGINS = [
  { variable: 'DATABASE_URL', user: 'app_login', role: 'viertelstunde_app' },
  { variable: 'PRICE_IMPORT_DATABASE_URL', user: 'price_login', role: 'viertelstunde_price_import' },
];

function stop(message) {
  console.error(message);
  process.exit(1);
}

const file = process.argv[2] ?? stop('Name the environment file.');
const env = parseEnv(readFileSync(file, 'utf8'));
if (!env.MIGRATION_DATABASE_URL) stop(`MIGRATION_DATABASE_URL is empty in ${file}.`);
if (LOGINS.some(({ variable }) => env[variable])) stop(`${file} already has logins. Nothing was changed.`);

let owner;
try {
  owner = new URL(env.MIGRATION_DATABASE_URL);
} catch {
  stop('MIGRATION_DATABASE_URL is not a valid address.');
}
const isLocal = ['127.0.0.1', 'localhost'].includes(owner.hostname);
owner.search = isLocal ? '' : '?sslmode=verify-full';

// Prisma's migration tool has its own names for the same TLS check.
const migration = new URL(owner);
if (!isLocal) migration.search = '?sslmode=require&sslaccept=strict';
const packageRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const prisma = join(dirname(createRequire(import.meta.url).resolve('prisma/package.json')), 'build/index.js');
try {
  execFileSync(process.execPath, [prisma, 'migrate', 'deploy'], {
    cwd: packageRoot,
    env: { ...process.env, MIGRATION_DATABASE_URL: migration.toString() },
    stdio: 'inherit',
  });
} catch {
  stop('The tables could not be created. No logins were added.');
}

const client = new pg.Client({ connectionString: owner.toString(), connectionTimeoutMillis: 15_000 });
try {
  await client.connect();
  await client.query('BEGIN');
  const lines = [];
  for (const { variable, user, role } of LOGINS) {
    const password = randomBytes(24).toString('hex');
    await client.query(`CREATE USER ${user} PASSWORD '${password}' IN ROLE ${role}`);
    const url = new URL(owner);
    url.username = user;
    url.password = password;
    lines.push(`${variable}=${url.toString()}`);
  }
  // Saved before the commit, so a password can never be lost.
  appendFileSync(file, `\n${lines.join('\n')}\n`);
  await client.query('COMMIT');
} catch (error) {
  // The code only: a database message could repeat the statement with its password.
  stop(`The logins could not be created (${error.code ?? error.name}).`);
} finally {
  await client.end();
}
console.log(`Tables, roles and logins are ready. The addresses are in ${file}.`);
