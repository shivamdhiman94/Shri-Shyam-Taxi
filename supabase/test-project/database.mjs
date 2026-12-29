// Runs every file of supabase/tests on the test project. Each file is one transaction that ends with a rollback,
// so nothing stays behind.
// Usage: npm run test:database
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { openProject, supabaseDir } from './project.mjs';

const testsDir = path.join(supabaseDir, 'tests');
const fixtures = await readFile(path.join(testsDir, 'fixtures.psql'), 'utf8');

const PREPARE = `begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';
create extension if not exists pgtap with schema extensions;
-- The checks count rows, so they need an empty database. The rollback brings everything back.
do $$
begin
  execute (
    select 'truncate ' || string_agg(format('%I.%I', schemaname, tablename), ', ') || ' restart identity'
    from pg_tables
    where schemaname in ('public', 'private') and tablename <> 'vehicle_types'
  );
  delete from auth.users;
end;
$$;`;

// Supabase returns the rows of one query only, so the checks are counted at the end.
const COUNT = `reset role;
select set_config('tests.failed', num_failed()::text, true);
select currval('__tresults___numb_seq') as checks, current_setting('tests.failed')::int as failed;
rollback;`;

function toOneTransaction(file, text) {
  let sql = text.replaceAll('\r\n', '\n').replace(/^\\ir fixtures\.psql$/m, () => fixtures);
  // The tests name the support number and a common sample number. No real number goes to the test project.
  sql = sql.replaceAll('8433062980', '6400000098').replaceAll('9876543210', '6400000099');
  sql = replaceOnce(file, sql, /^begin;$/gm, PREPARE);
  sql = replaceOnce(file, sql, /^select \* from finish\(\);\nrollback;\n*$/gm, COUNT);
  if (/\bcommit\b|^\\/im.test(sql)) throw new Error(`${file} cannot run here: it would leave something behind.`);
  return sql;
}

function replaceOnce(file, text, pattern, replacement) {
  if (text.match(pattern)?.length !== 1) throw new Error(`${file} does not have the usual start and end.`);
  return text.replace(pattern, () => replacement);
}

const files = (await readdir(testsDir)).filter((file) => file.endsWith('_test.sql')).sort();
const queries = await Promise.all(
  files.map(async (file) => toOneTransaction(file, await readFile(path.join(testsDir, file), 'utf8'))),
);
const { sql } = await openProject();
const total = { passed: 0, failed: 0 };
for (const [index, file] of files.entries()) {
  try {
    const [{ checks, failed }] = await sql(queries[index]);
    total.passed += checks - failed;
    total.failed += failed;
    console.log(`${failed ? 'FAIL' : 'ok  '} ${file}: ${checks - failed} passed, ${failed} failed`);
  } catch (error) {
    total.failed += 1;
    console.log(`FAIL ${file}: ${error.message}`);
  }
}
console.log(`\n${files.length} files: ${total.passed} checks passed, ${total.failed} checks failed`);
if (total.failed) console.log('To see which checks failed, run "npm test" in supabase/local-test.');
process.exitCode = total.failed || !total.passed ? 1 : 0;
