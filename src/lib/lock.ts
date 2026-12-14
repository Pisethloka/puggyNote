import crypto from "node:crypto";

const PBKDF2_ITERATIONS = 100_000;
const KEY_LEN = 32;
const PREFIX = "pbkdf2_sha256";

export function validatePasscodeInput(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length < 4) {
    throw new Error("Passcode must be at least 4 characters.");
  }
  if (trimmed.length > 64) {
    throw new Error("Passcode must be 64 characters or fewer.");
  }
  return trimmed;
}

export function hashPasscode(rawPasscode: string): string {
  const clean = validatePasscodeInput(rawPasscode);
  const salt = crypto.randomBytes(16);
  const dk = crypto.pbkdf2Sync(clean, salt, PBKDF2_ITERATIONS, KEY_LEN, "sha256");
  return `${PREFIX}$${PBKDF2_ITERATIONS}$${salt.toString("hex")}$${dk.toString("hex")}`;
}

export function verifyPasscode(rawPasscode: string, storedHash: string): boolean {
  const trimmed = rawPasscode.trim();
  if (!trimmed || !storedHash) return false;

  const parts = storedHash.split("$");
  if (parts.length !== 4 || parts[0] !== PREFIX) return false;

  const iterations = Number.parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 10_000 || iterations > 2_000_000) {
    return false;
  }

  const saltHex = parts[2];
  const expectedHex = parts[3];
  if (saltHex.length !== 32 || expectedHex.length !== 64) {
    return false;
  }

  try {
    const salt = Buffer.from(saltHex, "hex");
    const expected = Buffer.from(expectedHex, "hex");
    if (salt.length !== 16 || expected.length !== 32) {
      return false;
    }
    const derived = crypto.pbkdf2Sync(trimmed, salt, iterations, KEY_LEN, "sha256");
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function parseLockActionBody(raw: unknown): {
  action: "set" | "change" | "remove" | "verify";
  passcode?: string;
  currentPasscode?: string;
} {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("Invalid lock request payload.");
  }
  const obj = raw as Record<string, unknown>;
  const action = obj.action;
  if (
    action !== "set" &&
    action !== "change" &&
    action !== "remove" &&
    action !== "verify"
  ) {
    throw new Error("Action must be set, change, remove, or verify.");
  }
  return {
    action,
    passcode: typeof obj.passcode === "string" ? obj.passcode : undefined,
    currentPasscode:
      typeof obj.currentPasscode === "string" ? obj.currentPasscode : undefined,
  };
}
