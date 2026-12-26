import type {
  BeastRecord,
  DestinationStatus,
  RunRecord,
  StrategyConfig,
  SurvivingRunToken,
} from "../types/agent";

export interface StoredAutomationSession {
  signerType: "evm" | "starknet";
  signerProvider: string;
  signerAddress: string;
  destinationAddress: string;
  destinationStatus: DestinationStatus;
  privateKey: string;
  publicKey: string;
  automationAddress: string;
  createdAt: string;
}

const DB_NAME = "ls-grinder";
const STORE_NAME = "kv";
const SESSION_KEY = "session";
const STRATEGY_KEY = "strategy";

export interface PersistedHistory {
  runs: RunRecord[];
  beasts: BeastRecord[];
  finishedGameIds: string[];
  survivingReturns: SurvivingRunToken[];
}

export interface PersistedScanCache {
  version: 1;
  transferLastBlock: number;
  heldGameIds: string[];
  deadGameIds: string[];
  settledClaimGameIds: string[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Failed to open IndexedDB"));
  });
}

export async function saveSession(session: StoredAutomationSession): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(session, SESSION_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save session"));
  });
  db.close();
}

export async function loadSession(): Promise<StoredAutomationSession | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openDb();
  const res = await new Promise<StoredAutomationSession | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(SESSION_KEY);
    req.onsuccess = () => resolve((req.result as StoredAutomationSession | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Failed to load session"));
  });
  db.close();
  return res;
}

export async function clearSession(): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).delete(SESSION_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to clear session"));
  });
  db.close();
}

export async function saveStrategy(strategy: StrategyConfig): Promise<void> {
  if (typeof indexedDB === "undefined") return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(strategy, STRATEGY_KEY);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save strategy"));
  });
  db.close();
}

export async function loadStrategy(): Promise<Partial<StrategyConfig> | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openDb();
  const res = await new Promise<Partial<StrategyConfig> | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(STRATEGY_KEY);
    req.onsuccess = () =>
      resolve((req.result as Partial<StrategyConfig> | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Failed to load strategy"));
  });
  db.close();
  return res;
}

function historyKey(automationAddress: string): string {
  return `history:${automationAddress.toLowerCase()}`;
}

export async function saveHistory(
  automationAddress: string,
  history: PersistedHistory
): Promise<void> {
  if (typeof indexedDB === "undefined" || !automationAddress) return;
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readwrite");
    tx.objectStore(STORE_NAME).put(history, historyKey(automationAddress));
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error ?? new Error("Failed to save history"));
  });
  db.close();
}

export async function loadHistory(
  automationAddress: string
): Promise<PersistedHistory | null> {
  if (typeof indexedDB === "undefined" || !automationAddress) return null;
  const db = await openDb();
  const res = await new Promise<PersistedHistory | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, "readonly");
    const req = tx.objectStore(STORE_NAME).get(historyKey(automationAddress));
    req.onsuccess = () => resolve((req.result as PersistedHistory | undefined) ?? null);
    req.onerror = () => reject(req.error ?? new Error("Failed to load history"));
  });
  db.close();
  return res;
}

function scanCacheKey(automationAddress: string): string {
  return `scan-cache:${automationAddress.toLowerCase()}`;
}

export async function loadScanCache(
  automationAddress: string
): Promise<PersistedScanCache | null> {
  if (typeof indexedDB === "undefined" || !automationAddress) return null;
  try {
    const db = await openDb();
    const res = await new Promise<PersistedScanCache | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(scanCacheKey(automationAddress));
      req.onsuccess = () => {
        const raw = req.result as Partial<PersistedScanCache> | undefined;
        if (!raw || raw.version !== 1) {
          resolve(null);
          return;
        }
        resolve({
          version: 1,
          transferLastBlock:
            typeof raw.transferLastBlock === "number" ? raw.transferLastBlock : 0,
          heldGameIds: Array.isArray(raw.heldGameIds) ? raw.heldGameIds : [],
          deadGameIds: Array.isArray(raw.deadGameIds) ? raw.deadGameIds : [],
          settledClaimGameIds: Array.isArray(raw.settledClaimGameIds)
            ? raw.settledClaimGameIds
            : [],
        });
      };
      req.onerror = () =>
        reject(req.error ?? new Error("Failed to load scan cache"));
    });
    db.close();
    return res;
  } catch {
    return null;
  }
}

export async function saveScanCache(
  automationAddress: string,
  cache: PersistedScanCache
): Promise<void> {
  if (typeof indexedDB === "undefined" || !automationAddress) return;
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, "readwrite");
      tx.objectStore(STORE_NAME).put(cache, scanCacheKey(automationAddress));
      tx.oncomplete = () => resolve();
      tx.onerror = () =>
        reject(tx.error ?? new Error("Failed to save scan cache"));
    });
    db.close();
  } catch {
    // Best-effort cache; ignore quota/private-browsing errors
  }
}

export async function mergeScanCache(
  automationAddress: string,
  patch: {
    transferLastBlock?: number;
    heldGameIds?: string[];
    addDeadGameIds?: Iterable<string>;
    addSettledClaimGameIds?: Iterable<string>;
  }
): Promise<void> {
  if (typeof indexedDB === "undefined" || !automationAddress) return;
  const current = (await loadScanCache(automationAddress)) ?? {
    version: 1 as const,
    transferLastBlock: 0,
    heldGameIds: [],
    deadGameIds: [],
    settledClaimGameIds: [],
  };
  const deadSet = new Set(current.deadGameIds);
  if (patch.addDeadGameIds) {
    for (const id of patch.addDeadGameIds) deadSet.add(id);
  }
  const settledSet = new Set(current.settledClaimGameIds);
  if (patch.addSettledClaimGameIds) {
    for (const id of patch.addSettledClaimGameIds) settledSet.add(id);
  }
  const next: PersistedScanCache = {
    version: 1,
    transferLastBlock:
      patch.transferLastBlock !== undefined
        ? patch.transferLastBlock
        : current.transferLastBlock,
    heldGameIds:
      patch.heldGameIds !== undefined ? patch.heldGameIds : current.heldGameIds,
    deadGameIds: [...deadSet],
    settledClaimGameIds: [...settledSet],
  };
  await saveScanCache(automationAddress, next);
}

interface EncryptedBackupV1 {
  format: "ls-grinder-backup-v1";
  salt: string;
  iv: string;
  ciphertext: string;
}

function toBase64(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array<ArrayBuffer> {
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function deriveAesKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>
): Promise<CryptoKey> {
  const enc = new TextEncoder().encode(passphrase);
  const keyMaterial = await crypto.subtle.importKey("raw", enc, "PBKDF2", false, [
    "deriveKey",
  ]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 250_000, hash: "SHA-256" },
    keyMaterial,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export async function encryptSessionBackup(
  session: StoredAutomationSession,
  passphrase: string
): Promise<string> {
  if (passphrase.length < 4) {
    throw new Error("Passphrase must be at least 4 characters.");
  }
  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const iv = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(12)));
  const key = await deriveAesKey(passphrase, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(session));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
  const payload: EncryptedBackupV1 = {
    format: "ls-grinder-backup-v1",
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
  return JSON.stringify(payload, null, 2);
}

export async function decryptSessionBackup(
  jsonText: string,
  passphrase: string
): Promise<StoredAutomationSession> {
  const parsed = JSON.parse(jsonText) as Partial<EncryptedBackupV1>;
  if (
    parsed.format !== "ls-grinder-backup-v1" ||
    !parsed.salt ||
    !parsed.iv ||
    !parsed.ciphertext
  ) {
    throw new Error("Invalid backup file format.");
  }
  const salt = fromBase64(parsed.salt);
  const iv = fromBase64(parsed.iv);
  const ciphertext = fromBase64(parsed.ciphertext);
  const key = await deriveAesKey(passphrase, salt);
  let decrypted: ArrayBuffer;
  try {
    decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, ciphertext);
  } catch {
    throw new Error("Wrong passphrase or corrupted backup file.");
  }
  const session = JSON.parse(new TextDecoder().decode(decrypted)) as StoredAutomationSession;
  if (!session.privateKey || !session.automationAddress || !session.signerAddress) {
    throw new Error("Backup payload is missing wallet credentials.");
  }
  return session;
}
