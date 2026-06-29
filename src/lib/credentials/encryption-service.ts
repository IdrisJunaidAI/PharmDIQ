import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ENCRYPTION_VERSION = "v1";
const ENCRYPTION_ALGORITHM = "aes-256-gcm";
const IV_BYTE_LENGTH = 12;
const AUTH_TAG_BYTE_LENGTH = 16;
const KEY_BYTE_LENGTH = 32;

export type EncryptionKeyStatus = "configured" | "missing" | "weak";

export interface EncryptionKeyValidation {
  status: EncryptionKeyStatus;
  reason: "configured" | "missing" | "placeholder" | "too_short" | "low_entropy";
}

export interface EncryptedPayload {
  version: typeof ENCRYPTION_VERSION;
  algorithm: typeof ENCRYPTION_ALGORITHM;
  keyVersion: string;
  iv: string;
  authTag: string;
  ciphertext: string;
}

const weakKeyMarkers = ["replace_with", "placeholder", "changeme", "password", "secret", "example"];

function normalizeBase64Url(value: string) {
  return value.replace(/-/g, "+").replace(/_/g, "/");
}

function decodeKeyMaterial(value: string) {
  const trimmed = value.trim();
  const normalized = normalizeBase64Url(trimmed);

  try {
    const decoded = Buffer.from(normalized, "base64");
    if (decoded.length >= KEY_BYTE_LENGTH) {
      return decoded;
    }
  } catch {
    // Fall back to UTF-8 handling below.
  }

  return Buffer.from(trimmed, "utf8");
}

function hasLowEntropy(material: Buffer) {
  const uniqueByteCount = new Set(material).size;
  return uniqueByteCount < 12;
}

export function validateMicrosoftTokenEncryptionKey(
  env: Record<string, string | undefined> = process.env
): EncryptionKeyValidation {
  const value = env.MICROSOFT_TOKEN_ENCRYPTION_KEY;

  if (!value?.trim()) {
    return { status: "missing", reason: "missing" };
  }

  const normalized = value.toLowerCase();
  if (weakKeyMarkers.some((marker) => normalized.includes(marker))) {
    return { status: "weak", reason: "placeholder" };
  }

  const material = decodeKeyMaterial(value);

  if (material.length < KEY_BYTE_LENGTH) {
    return { status: "weak", reason: "too_short" };
  }

  if (hasLowEntropy(material)) {
    return { status: "weak", reason: "low_entropy" };
  }

  return { status: "configured", reason: "configured" };
}

export class EncryptionConfigurationError extends Error {
  constructor(readonly validation: EncryptionKeyValidation) {
    super("Microsoft token encryption key is not configured with sufficient entropy.");
    this.name = "EncryptionConfigurationError";
  }
}

export class EncryptionService {
  readonly keyVersion: string;
  private readonly key: Buffer;

  constructor(keyMaterial: string, keyVersion = ENCRYPTION_VERSION) {
    const validation = validateMicrosoftTokenEncryptionKey({ MICROSOFT_TOKEN_ENCRYPTION_KEY: keyMaterial });

    if (validation.status !== "configured") {
      throw new EncryptionConfigurationError(validation);
    }

    this.key = decodeKeyMaterial(keyMaterial).subarray(0, KEY_BYTE_LENGTH);
    this.keyVersion = keyVersion;
  }

  encrypt(plaintext: string): string {
    const iv = randomBytes(IV_BYTE_LENGTH);
    const cipher = createCipheriv(ENCRYPTION_ALGORITHM, this.key, iv, {
      authTagLength: AUTH_TAG_BYTE_LENGTH
    });
    const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    const payload: EncryptedPayload = {
      version: ENCRYPTION_VERSION,
      algorithm: ENCRYPTION_ALGORITHM,
      keyVersion: this.keyVersion,
      iv: iv.toString("base64url"),
      authTag: authTag.toString("base64url"),
      ciphertext: ciphertext.toString("base64url")
    };

    return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  }

  decrypt(serializedPayload: string): string {
    const payload = this.parsePayload(serializedPayload);
    const decipher = createDecipheriv(ENCRYPTION_ALGORITHM, this.key, Buffer.from(payload.iv, "base64url"), {
      authTagLength: AUTH_TAG_BYTE_LENGTH
    });

    decipher.setAuthTag(Buffer.from(payload.authTag, "base64url"));

    return Buffer.concat([
      decipher.update(Buffer.from(payload.ciphertext, "base64url")),
      decipher.final()
    ]).toString("utf8");
  }

  private parsePayload(serializedPayload: string): EncryptedPayload {
    const payload = JSON.parse(Buffer.from(serializedPayload, "base64url").toString("utf8")) as EncryptedPayload;

    if (payload.version !== ENCRYPTION_VERSION || payload.algorithm !== ENCRYPTION_ALGORITHM) {
      throw new Error("Unsupported encrypted credential format.");
    }

    if (!payload.iv || !payload.authTag || !payload.ciphertext || !payload.keyVersion) {
      throw new Error("Encrypted credential payload is incomplete.");
    }

    return payload;
  }
}

export function createEncryptionServiceFromEnv(env: Record<string, string | undefined> = process.env) {
  const validation = validateMicrosoftTokenEncryptionKey(env);

  if (validation.status !== "configured" || !env.MICROSOFT_TOKEN_ENCRYPTION_KEY) {
    throw new EncryptionConfigurationError(validation);
  }

  return new EncryptionService(env.MICROSOFT_TOKEN_ENCRYPTION_KEY);
}
