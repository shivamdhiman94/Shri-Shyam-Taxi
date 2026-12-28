import * as SecureStore from 'expo-secure-store';

// Where the login session (its tokens, never the password) is kept.
//
// It is always in memory. With "Remember Me" it is also in the phone's secure storage (Keychain on
// iOS, Keystore on Android), so the person is still signed in after closing the app.

export const SESSION_KEY = 'shri-shyam-taxi-session';
const MAX_UNUSED_DAYS = 30;
// Some phones refuse values above 2048 bytes, so the session is split up.
const PART_LENGTH = 1800;

type Index = { slot: 'a' | 'b'; parts: number; savedAt: number };

const options: SecureStore.SecureStoreOptions = {
  keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
};
const indexKey = `${SESSION_KEY}.index`;
const partKey = (slot: string, part: number) => `${SESSION_KEY}.${slot}${part}`;

const memory = new Map<string, string>();
let remember = false;
let loaded = false;
let queue: Promise<unknown> = Promise.resolve();

// One change at a time, so a save and a sign-out cannot mix.
function inOrder<T>(work: () => Promise<T>): Promise<T> {
  const result = queue.then(work);
  queue = result.catch(() => undefined);
  return result;
}

async function readIndex(): Promise<Index | null> {
  const text = await SecureStore.getItemAsync(indexKey, options);
  return text ? (JSON.parse(text) as Index) : null;
}

async function removeParts(index: Index | null) {
  for (let part = 0; part < (index?.parts ?? 0); part += 1) {
    await SecureStore.deleteItemAsync(partKey(index!.slot, part), options);
  }
}

// The new session goes next to the old one, and the index switches last. If the app is closed
// halfway, the old session is still complete.
async function save(value: string) {
  const old = await readIndex();
  const slot = old?.slot === 'a' ? 'b' : 'a';
  const parts = Math.ceil(value.length / PART_LENGTH);
  for (let part = 0; part < parts; part += 1) {
    const text = value.slice(part * PART_LENGTH, (part + 1) * PART_LENGTH);
    await SecureStore.setItemAsync(partKey(slot, part), text, options);
  }
  const index: Index = { slot, parts, savedAt: Date.now() };
  await SecureStore.setItemAsync(indexKey, JSON.stringify(index), options);
  await removeParts(old);
}

async function erase() {
  const index = await readIndex();
  await SecureStore.deleteItemAsync(indexKey, options);
  await removeParts(index);
}

async function load(): Promise<string | null> {
  const index = await readIndex();
  if (!index) return null;
  if (Date.now() - index.savedAt > MAX_UNUSED_DAYS * 24 * 60 * 60 * 1000) {
    await erase();
    return null;
  }
  let value = '';
  for (let part = 0; part < index.parts; part += 1) {
    value += (await SecureStore.getItemAsync(partKey(index.slot, part), options)) ?? '';
  }
  return value;
}

const warn = (error: unknown) =>
  console.warn('Secure storage failed:', error instanceof Error ? error.message : 'unknown error');

// The Supabase client reads and writes its session through this.
export const sessionStorage = {
  getItem: (key: string) =>
    inOrder(async () => {
      if (key === SESSION_KEY && !loaded) {
        loaded = true;
        const saved = await load().catch(warn);
        if (saved) {
          memory.set(key, saved);
          remember = true;
        }
      }
      return memory.get(key) ?? null;
    }),
  setItem: (key: string, value: string) =>
    inOrder(async () => {
      loaded = true;
      memory.set(key, value);
      if (key === SESSION_KEY && remember) await save(value).catch(warn);
    }),
  removeItem: (key: string) =>
    inOrder(async () => {
      memory.delete(key);
      if (key === SESSION_KEY) await erase().catch(warn);
    }),
};

// Called once a login is complete, with the choice made in "Remember Me".
export const rememberSession = (choice: boolean) =>
  inOrder(async () => {
    remember = choice;
    const session = memory.get(SESSION_KEY);
    await (choice && session ? save(session) : erase()).catch(warn);
  });

// Removes the session from this phone, also when the server cannot be reached.
export const forgetSession = () =>
  inOrder(async () => {
    remember = false;
    loaded = true;
    memory.clear();
    await erase().catch(warn);
  });
