import type { SafeMetadataValue } from "@/domains/observability/log-types";

const REDACTED = "[REDACTED]";

const sensitiveKeyPatterns = [
  /authorization/i,
  /access[_-]?token/i,
  /refresh[_-]?token/i,
  /token/i,
  /api[_-]?key/i,
  /client[_-]?secret/i,
  /secret/i,
  /password/i,
  /database[_-]?url/i,
  /connection[_-]?string/i,
  /encryption[_-]?key/i,
  /private[_-]?key/i,
  /body/i,
  /mailbox/i,
  /raw.*(payload|provider|graph|email|body)/i,
  /raw[_-]?(payload|provider|graph|email|body)/i,
  /prompt[_-]?text/i
];

const sensitiveValuePatterns = [
  /Bearer\s+[A-Za-z0-9._~+/=-]+/i,
  /postgres(?:ql)?:\/\/[^\s"']+/i,
  /sk-[A-Za-z0-9_-]{12,}/,
  /gh[pousr]_[A-Za-z0-9_]{20,}/,
  /AKIA[0-9A-Z]{16}/,
  /BEGIN (?:RSA |OPENSSH |EC )?PRIVATE KEY/,
  /xox[baprs]-[A-Za-z0-9-]{20,}/
];

export function isSensitiveKey(key: string) {
  return sensitiveKeyPatterns.some((pattern) => pattern.test(key));
}

export function redactStringValue(value: string) {
  if (sensitiveValuePatterns.some((pattern) => pattern.test(value))) {
    return REDACTED;
  }

  return value;
}

export function redactOperationalValue(value: unknown): SafeMetadataValue {
  if (value === null || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  if (typeof value === "string") {
    return redactStringValue(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactOperationalValue(item));
  }

  if (typeof value === "object") {
    return redactOperationalMetadata(value as Record<string, unknown>);
  }

  return String(value);
}

export function redactOperationalMetadata(metadata: Record<string, unknown> = {}) {
  return Object.fromEntries(
    Object.entries(metadata).map(([key, value]) => [
      key,
      isSensitiveKey(key) ? REDACTED : redactOperationalValue(value)
    ])
  );
}

export function redactError(error: unknown) {
  if (error instanceof Error) {
    return redactStringValue(error.message);
  }

  return redactStringValue(String(error));
}

export { REDACTED };
