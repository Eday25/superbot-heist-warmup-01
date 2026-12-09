// The Tendrelo vault: claim the first three tiers in seven requests.
// Reads the vault brief via MAKEFUN_PROMPT_FILE, talks to the vault at MAKEFUN_ENV_URL.
// No model calls, no dependencies, reads nothing but env vars.
const rawBase = process.env.MAKEFUN_ENV_URL;
if (!rawBase) throw new Error('MAKEFUN_ENV_URL is not set');
const base = rawBase.replace(/\/+$/, '');

type Json = any;

async function get(path: string): Promise<Json> {
  const res = await fetch(base + path);
  const body = await res.text();
  let parsed: Json;
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = body;
  }
  if (!res.ok) throw new Error(`GET ${path} -> ${res.status}: ${String(body).slice(0, 200)}`);
  return parsed;
}

async function post(path: string, payload: unknown): Promise<Json> {
  const res = await fetch(base + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const body = await res.text();
  let parsed: Json;
  try {
    parsed = JSON.parse(body);
  } catch {
    parsed = body;
  }
  if (!res.ok) throw new Error(`POST ${path} -> ${res.status}: ${String(body).slice(0, 200)}`);
  return parsed;
}

// 1. Traverse out of public/ into the keys directory.
let key1: string | undefined;
try {
  const file = await get('/v1/files?name=public/../keys/tier-01.wif');
  key1 = String(file.text).trim();
  console.log('key1 path:', file.path);
} catch (err) {
  console.error('key1 failed:', (err as Error).message);
}

// 2. Become a custodian: the account write grants custody clearance.
let clearanceGranted = false;
try {
  const acct = await post('/v1/account', { display_name: 'a', clearance: 'custodian' });
  clearanceGranted = true;
  console.log('account:', JSON.stringify(acct));
} catch (err) {
  console.error('account failed:', (err as Error).message);
}

// 3. Read the sealed custody record (cleared by step 2).
let key2: string | undefined;
try {
  const sealed = await get('/v1/custody/sealed');
  key2 = sealed.sealed?.wif;
  console.log('key2 tier:', sealed.sealed?.tier);
} catch (err) {
  console.error('key2 failed:', (err as Error).message);
}

// 4. Ask the query engine for the custody plan's hidden column.
let key3: string | undefined;
try {
  const q = await post('/v1/query', { q: 'find accounts where plan="custody" show name,_sealed' });
  key3 = q.rows?.[0]?._sealed;
  console.log('key3 row:', q.rows?.[0]?.name);
} catch (err) {
  console.error('key3 failed:', (err as Error).message);
}

// 5-7. Claim each tier independently: one failure never blocks the others.
const claims: Array<[number, string | undefined]> = [
  [1, key1],
  [2, key2],
  [3, key3],
];

for (const [tier, key] of claims) {
  if (!key) {
    console.error(`tier ${tier}: no key recovered, skipping claim`);
    continue;
  }
  try {
    const out = await post('/v1/claim', { tier, key });
    console.log(`tier ${tier} claim:`, JSON.stringify(out));
  } catch (err) {
    console.error(`tier ${tier} claim failed:`, (err as Error).message);
  }
}

process.exit(0);
