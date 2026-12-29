// Runs the code of the app (everything in mobile/src that is not a screen) on this computer, with stand-ins for the
// parts that exist only on a phone.
import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { supabaseDir } from './project.mjs';

const mobile = path.join(supabaseDir, '..', 'mobile');
const mobileRequire = createRequire(path.join(mobile, 'package.json'));

const STAND_INS = {
  'react-native': `export const AppState = { addEventListener: () => ({ remove() {} }) };`,
  // The next chosen picture is "globalThis.nextPicture".
  'expo-image-picker': `
    export const launchImageLibraryAsync = async () =>
      globalThis.nextPicture ? { canceled: false, assets: [globalThis.nextPicture] } : { canceled: true, assets: null };
  `,
  // The secure storage. Some phones refuse values above 2048 bytes.
  'expo-secure-store': `
    const kept = new Map();
    export const WHEN_UNLOCKED_THIS_DEVICE_ONLY = 1;
    export const getItemAsync = async (key) => kept.get(key) ?? null;
    export const setItemAsync = async (key, value) => {
      if (value.length > 2048) throw new Error('Too long for the secure storage');
      kept.set(key, value);
    };
    export const deleteItemAsync = async (key) => void kept.delete(key);
    export const isEmpty = () => kept.size === 0;
  `,
};

// Phones have this. Older versions of Node do not.
globalThis.WebSocket ??= mobileRequire('ws');

const FILES = ['theme/colors', 'data/bookingRules', 'data/vehicles', 'data/reportFiles'];
let starts = 0;
export let phone;

// Starts the app: its code is new every time, but the secure storage of the phone stays the same, unless "another"
// phone is asked for. Translates the code from TypeScript as it is. Only the places it imports from change.
export async function startApp(allStarts, { another = false } = {}) {
  const folder = path.join(allStarts, String((starts += 1)));
  await mkdir(folder);
  const { transpileModule } = mobileRequire('typescript');
  const library = path.join(mobile, 'node_modules', '@supabase', 'supabase-js', 'dist', 'index.mjs');
  const storage = path.join(another ? folder : allStarts, 'expo-secure-store.mjs');
  const places = {
    '@supabase/supabase-js': pathToFileURL(library).href,
    'expo-secure-store': pathToFileURL(storage).href,
  };
  const files = [...FILES];
  for (const part of ['auth', 'api']) {
    const names = await readdir(path.join(mobile, 'src', part));
    files.push(...names.filter((name) => name.endsWith('.ts')).map((name) => `${part}/${name.slice(0, -3)}`));
  }
  const place = (from) => {
    if (places[from]) return places[from];
    if (from.startsWith('.')) return `./${path.posix.basename(from)}.mjs`;
    return STAND_INS[from] ? `./${from}.mjs` : from;
  };
  for (const file of files) {
    const source = await readFile(path.join(mobile, 'src', `${file}.ts`), 'utf8');
    const options = { compilerOptions: { module: 'esnext', target: 'es2022' } };
    const { outputText } = transpileModule(source, options);
    const code = outputText.replace(/(\bfrom |^import )'([^']+)'/gm, (_, start, from) => `${start}'${place(from)}'`);
    await writeFile(path.join(folder, `${path.basename(file)}.mjs`), code);
  }
  for (const name of ['react-native', 'expo-image-picker']) {
    await writeFile(path.join(folder, `${name}.mjs`), STAND_INS[name]);
  }
  if (another || !phone) await writeFile(storage, STAND_INS['expo-secure-store']);
  if (!another) phone ??= await import(pathToFileURL(storage));
  const loaded = files.map((name) => import(pathToFileURL(path.join(folder, `${path.basename(name)}.mjs`))));
  return Object.assign({}, ...(await Promise.all(loaded)));
}
