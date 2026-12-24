import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const DATA_DIR = path.join(process.cwd(), "data");
const MASTER_KEY_PATH = path.join(DATA_DIR, ".secret-vault.key");
const ENCRYPTED_KEY_PATH = path.join(DATA_DIR, "gemini-key.enc");
const MAX_API_KEY_LEN = 512;
const MAX_MODEL_LEN = 120;

export interface GeminiSecretStatusResult {
  hasGeminiKey: boolean;
  maskedKey: string | null;
  storage: string;
}

export function validateApiKey(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("API key cannot be empty.");
  }
  if (trimmed.length > MAX_API_KEY_LEN) {
    throw new Error("API key is too long.");
  }
  if (/[\x00-\x20\x7f]/.test(trimmed)) {
    throw new Error("API key cannot contain spaces or control characters.");
  }
  return trimmed;
}

export function validateGeminiModel(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new Error("Gemini model name cannot be empty.");
  }
  if (trimmed.length > MAX_MODEL_LEN) {
    throw new Error("Gemini model name is too long.");
  }
  if (!/^[a-zA-Z0-9._-]+$/.test(trimmed)) {
    throw new Error("Gemini model name contains invalid characters.");
  }
  return trimmed;
}

export function maskApiKey(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length >= 10) {
    return `${trimmed.slice(0, 4)}••••${trimmed.slice(-4)}`;
  }
  return "••••••••";
}

function getOrCreateMasterKey(): Buffer {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  if (fs.existsSync(MASTER_KEY_PATH)) {
    const existing = fs.readFileSync(MASTER_KEY_PATH);
    if (existing.length === 32) {
      return existing;
    }
  }
  const key = crypto.randomBytes(32);
  fs.writeFileSync(MASTER_KEY_PATH, key, { mode: 0o600 });
  return key;
}

export function saveGeminiSecret(rawKey: string): GeminiSecretStatusResult {
  const clean = validateApiKey(rawKey);
  const masterKey = getOrCreateMasterKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", masterKey, iv);
  const ciphertext = Buffer.concat([cipher.update(clean, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  const payload = Buffer.concat([iv, authTag, ciphertext]);

  fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpPath = `${ENCRYPTED_KEY_PATH}.tmp`;
  fs.writeFileSync(tmpPath, payload, { mode: 0o600 });
  fs.renameSync(tmpPath, ENCRYPTED_KEY_PATH);

  return {
    hasGeminiKey: true,
    maskedKey: maskApiKey(clean),
    storage: "encrypted-file",
  };
}

export function loadGeminiSecret(): string | null {
  if (!fs.existsSync(ENCRYPTED_KEY_PATH) || !fs.existsSync(MASTER_KEY_PATH)) {
    return null;
  }
  const masterKey = fs.readFileSync(MASTER_KEY_PATH);
  if (masterKey.length !== 32) {
    return null;
  }
  const payload = fs.readFileSync(ENCRYPTED_KEY_PATH);
  if (payload.length < 29) {
    throw new Error("Saved Gemini API key file is corrupted.");
  }
  const iv = payload.subarray(0, 12);
  const authTag = payload.subarray(12, 28);
  const ciphertext = payload.subarray(28);
  const decipher = crypto.createDecipheriv("aes-256-gcm", masterKey, iv);
  decipher.setAuthTag(authTag);
  const plaintext = Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString("utf8").trim();
  return plaintext || null;
}

export function getGeminiSecretStatus(): GeminiSecretStatusResult {
  try {
    const secret = loadGeminiSecret();
    if (!secret) {
      return { hasGeminiKey: false, maskedKey: null, storage: "encrypted-file" };
    }
    return {
      hasGeminiKey: true,
      maskedKey: maskApiKey(secret),
      storage: "encrypted-file",
    };
  } catch {
    return { hasGeminiKey: false, maskedKey: null, storage: "encrypted-file" };
  }
}

export function deleteGeminiSecret(): GeminiSecretStatusResult {
  try {
    if (fs.existsSync(ENCRYPTED_KEY_PATH)) {
      fs.unlinkSync(ENCRYPTED_KEY_PATH);
    }
  } catch {
    throw new Error("Failed to remove saved Gemini API key.");
  }
  return { hasGeminiKey: false, maskedKey: null, storage: "encrypted-file" };
}
