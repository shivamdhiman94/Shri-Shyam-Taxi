// Writes website/privacy-policy.html from the text in the app, so that both always say the same.
// Usage: npm run website
import { readFile, writeFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/data/privacyPolicy.ts', import.meta.url), 'utf8');
const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } }).outputText;
const { privacyPolicy } = await import(`data:text/javascript,${encodeURIComponent(code)}`);
const safe = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

const page = `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Privacy Policy - Shri Shyam Taxi</title>
<link rel="stylesheet" href="style.css">
<main>
<p class="name">Shri Shyam Taxi</p>
<h1>Privacy Policy</h1>
${privacyPolicy.map(({ title, text }) => `<h2>${safe(title)}</h2>\n<p>${safe(text)}</p>`).join('\n')}
<p><a href="delete-account.html">Delete your account</a></p>
</main>
</html>
`;
await writeFile(new URL('../../website/privacy-policy.html', import.meta.url), page);
console.log('website/privacy-policy.html is written');
