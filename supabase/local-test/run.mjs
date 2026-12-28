// Usage: npm test              a line for each test file
//        npm test -- --all     also the name of every check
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
  const result = { file, passed: 0, failed: 0, lines: [] };
  let finished = false;
  try {
    for (const { rows = [] } of [await client.query(sql)].flat()) {
      for (const line of rows.flatMap((row) => Object.values(row).join('').split('\n'))) {
        if (line.startsWith('ok ')) result.passed += 1;
        else if (line.startsWith('not ok ')) result.failed += 1;
        else if (/^1\.\.\d+$/.test(line)) finished = true;
        // Lines that start with "#" explain the failed check above them.
        if (/^(ok |not ok |#)/.test(line)) result.lines.push(line);
      }
    }
    if (!finished) throw new Error('The file ended without calling finish()');
  } catch (error) {
    // The rest of the file did not run, so this counts as a failed check.
    const place = error.position ? sql.slice(error.position - 1).slice(0, 160) : error.where;
    result.failed += 1;
    result.lines.push(`Stopped: ${error.message}`, place ?? '');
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

    const showAll = process.argv.includes('--all');
    const total = { files: 0, passed: 0, failed: 0 };
    for (const file of await testFiles()) {
      const result = await runTestFile(database.connect, file);
      total.files += 1;
      total.passed += result.passed;
      total.failed += result.failed;
      console.log(`${result.failed ? 'FAIL' : 'ok  '} ${file}: ${result.passed} passed, ${result.failed} failed`);
      for (const line of result.lines) {
        if (showAll || !line.startsWith('ok ')) console.log(`       ${line}`);
      }
    }
    console.log(`\n${total.files} files: ${total.passed} checks passed, ${total.failed} checks failed`);
    process.exitCode = total.failed || !total.passed ? 1 : 0;
  } finally {
    await database.stop();
  }
}
