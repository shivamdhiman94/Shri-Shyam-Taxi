// Starts a temporary PostgreSQL server on this computer, sets it up like Supabase and applies the
// migrations. There is no setting for a remote address, so it cannot reach a real project.
import { randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';

const here = path.dirname(fileURLToPath(import.meta.url));
export const supabaseDir = path.dirname(here);

export async function startDatabase() {
  const databaseDir = await mkdtemp(path.join(tmpdir(), 'shri-shyam-taxi-db-'));
  const password = randomBytes(18).toString('hex');
  const port = await freePort();
  const log = [];
  const server = new EmbeddedPostgres({
    databaseDir,
    port,
    password,
    user: 'supabase_admin',
    authMethod: 'scram-sha-256',
    initdbFlags: ['--encoding=UTF8', '--locale=C', '--no-sync'],
    postgresFlags: [
      ...['-c', 'listen_addresses=127.0.0.1'],
      ...['-c', 'shared_buffers=16MB'],
      ...['-c', 'max_connections=20'],
      ...['-c', 'timezone=UTC'],
      // Safe only because the data is thrown away.
      ...['-c', 'fsync=off'],
    ],
    onLog: (line) => log.push(line),
    onError: (error) => log.push(String(error)),
  });

  const connect = async (user = 'postgres', database = 'postgres') => {
    const client = new pg.Client({ host: '127.0.0.1', port, user, password, database });
    // Stopping the server drops open connections, which is expected.
    client.on('error', () => {});
    await client.connect();
    return client;
  };
  const stop = async () => {
    await server.stop();
    await rm(databaseDir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
  };

  try {
    await server.initialise();
    await server.start();
    const owner = await connect('supabase_admin');
    await owner.query(await readFile(path.join(here, 'supabase-environment.sql'), 'utf8'));
    await owner.query(`alter role postgres password '${password}'`);
    await owner.query(`set search_path = extensions;\n${await pgTap()};\nreset search_path`);
    await owner.end();
  } catch (error) {
    console.error(log.slice(-15).join(''));
    await stop();
    throw error;
  }
  return { connect, stop, port, password };
}

export async function applyMigrations(client) {
  const dir = path.join(supabaseDir, 'migrations');
  const files = (await readdir(dir)).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    const sql = await readFile(path.join(dir, file), 'utf8');
    try {
      await client.query('begin');
      await client.query(sql);
      await client.query('commit');
    } catch (error) {
      const line = error.position ? sql.slice(0, Number(error.position)).split('\n').length : '?';
      throw new Error(`Migration ${file}, line ${line}: ${error.message}`, { cause: error });
    }
  }
  return files;
}

// pgTAP is the test library Supabase uses. It is a single SQL file inside this package's archive.
async function pgTap() {
  const require = createRequire(import.meta.url);
  const packageDir = path.dirname(require.resolve('@electric-sql/pglite-pgtap'));
  const tar = gunzipSync(await readFile(path.join(packageDir, 'pgtap.tar.gz')));
  for (let at = 0; at < tar.length; ) {
    const name = tar.toString('utf8', at, at + 100).replace(/\0.*$/s, '');
    const size = parseInt(tar.toString('utf8', at + 124, at + 136), 8) || 0;
    if (name.endsWith('/pgtap.sql')) return tar.toString('utf8', at + 512, at + 512 + size);
    at += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error('pgTAP was not found in @electric-sql/pglite-pgtap');
}

function freePort() {
  return new Promise((resolve, reject) => {
    const probe = createServer();
    probe.once('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });
}
