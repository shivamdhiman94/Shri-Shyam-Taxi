// Usage: npm test
// Applies every migration to a temporary database, then runs every file in supabase/tests.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { applyMigrations, startDatabase, supabaseDir } from './database.mjs';

const testsDir = path.join(supabaseDir, 'tests');

// "\ir file" includes another file, as it does in psql (which "supabase test db" uses).
async function readTest(file) {
  const sql = await readFile(path.join(testsDir, file), 'utf8');
  const include = /^\\ir (\S+)$/m.exec(sql);
  if (!include) return sql;
  const included = await readFile(path.join(testsDir, include[1]), 'utf8');
  return sql.replace(include[0], () => included);
}

export async function runTestFile(connect, file) {
  const sql = await readTest(file);
  const client = await connect();
  const result = { file, passed: 0, failures: [] };
  let finished = false;
  try {
    for (const { rows = [] } of [await client.query(sql)].flat()) {
      for (const line of rows.flatMap((row) => Object.values(row).join('').split('\n'))) {
        if (line.startsWith('ok ')) result.passed += 1;
        else if (/^(not ok|#)/.test(line)) result.failures.push(line);
        else if (/^1\.\.\d+$/.test(line)) finished = true;
      }
    }
    if (!finished) result.failures.push('The file ended without calling finish()');
  } catch (error) {
    const place = error.position ? sql.slice(error.position - 1).slice(0, 160) : error.where;
    result.failures.push(`SQL error: ${error.message}`, place ?? '');
  } finally {
    await client.end();
  }
  return result;
}

export const testFiles = async () =>
  (await readdir(testsDir)).filter((file) => file.endsWith('_test.sql')).sort();

if (process.argv[1] && path.resolve(process.argv[1]) === path.join(import.meta.dirname, 'run.mjs')) {
  const database = await startDatabase();
  try {
    const client = await database.connect();
    const version = (await client.query('show server_version')).rows[0].server_version;
    const migrations = await applyMigrations(client);
    await client.end();
    console.log(`PostgreSQL ${version}: ${migrations.length} migrations applied\n`);

    let passed = 0;
    let failed = 0;
    for (const file of await testFiles()) {
      const result = await runTestFile(database.connect, file);
      passed += result.passed;
      failed += result.failures.length ? 1 : 0;
      console.log(`${result.failures.length ? 'FAIL' : 'ok  '} ${file} (${result.passed} checks passed)`);
      for (const line of result.failures) console.log(`       ${line}`);
    }
    console.log(`\n${passed} checks passed, ${failed} files failed`);
    process.exitCode = failed || !passed ? 1 : 0;
  } finally {
    await database.stop();
  }
}
