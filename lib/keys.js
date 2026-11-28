import { randomBytes, createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const KEYS_FILE = fileURLToPath(new URL('../keys.json', import.meta.url));

export async function loadKeys() {
  try {
    const raw = await readFile(KEYS_FILE, 'utf-8');
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export async function saveKeys(keys) {
  await writeFile(KEYS_FILE, JSON.stringify(keys, null, 2), 'utf-8');
}

export async function generateApiKey(name = 'Developer Key', model = 'kortex-1') {
  const keys = await loadKeys();
  const modelPrefix = model.replace('-1', '');
  const token = randomBytes(20).toString('hex');
  const rawKey = `f0undr-${modelPrefix}-${token}`;
  const keyHash = createHash('sha256').update(rawKey).digest('hex');

  const newKeyRecord = {
    id: `key_${modelPrefix}_${Date.now()}`,
    name,
    model,
    prefix: rawKey.slice(0, 16) + '...',
    hash: keyHash,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
    status: 'active',
  };

  keys.push(newKeyRecord);
  await saveKeys(keys);

  return {
    rawKey,
    record: newKeyRecord,
  };
}

export async function validateApiKey(rawKey = '') {
  if (!rawKey || !rawKey.startsWith('f0undr-')) return false;
  const hash = createHash('sha256').update(rawKey).digest('hex');
  const keys = await loadKeys();
  const record = keys.find((k) => k.hash === hash && k.status === 'active');
  if (record) {
    record.lastUsedAt = new Date().toISOString();
    await saveKeys(keys);
    return record;
  }
  return false;
}

export async function listApiKeys() {
  const keys = await loadKeys();
  return keys.map(({ hash, ...safe }) => safe);
}

export async function revokeApiKey(id) {
  const keys = await loadKeys();
  const target = keys.find((k) => k.id === id);
  if (target) {
    target.status = 'revoked';
    await saveKeys(keys);
    return true;
  }
  return false;
}
