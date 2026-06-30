const MAX_METADATA_STRING_LENGTH = 500;

const sensitiveTextPatterns = [
  /(authorization\s*:\s*)bearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bbearer\s+[A-Za-z0-9._~+/=-]+/gi,
  /\bsk-(?:live|proj|test)-[A-Za-z0-9_-]+/gi,
  /\b(api[_-]?key|oauth[_-]?token|access[_-]?token|refresh[_-]?token|client[_-]?secret|encryption[_-]?key)\s*[:=]\s*["']?[^"'\s,;}]+/gi
];

const sensitiveMetadataKeyPattern =
  /(api.?key|oauth|token|authorization|client.?secret|encryption.?key|credential|encrypted.?token|refresh|access)/i;

const rawPayloadPatterns = [
  /raw.?provider.?payload/i,
  /raw.?payload/i,
  /raw.?response/i,
  /full.?provider.?payload/i,
  /provider.?payload/i,
  /"@odata\./i,
  /"body"\s*:/i,
  /"mimeContent"\s*:/i,
  /"encryptedAccessToken"\s*:/i,
  /"encryptedRefreshToken"\s*:/i
];

/** Result returned after prompt text sanitization. */
export interface PromptTextSanitizationResult {
  value: string;
  redactionApplied: boolean;
}

/** Result returned after prompt metadata redaction. */
export interface PromptMetadataRedactionResult {
  metadata: Record<string, unknown>;
  redactionApplied: boolean;
  redactedMetadataKeys: string[];
}

/** Returns whether text appears to contain a full raw provider payload or credential payload. */
export function containsUnsafePromptPayload(value: string | undefined) {
  return Boolean(value && rawPayloadPatterns.some((pattern) => pattern.test(value)));
}

/** Returns whether a metadata key is sensitive and should be redacted from prompt packages. */
export function isSensitivePromptMetadataKey(key: string) {
  return sensitiveMetadataKeyPattern.test(key);
}

/** Sanitizes prompt text without echoing secret-like values into prompt packages. */
export function sanitizePromptText(value: string): PromptTextSanitizationResult {
  let redactionApplied = false;
  const sanitized = sensitiveTextPatterns.reduce((current, pattern) => {
    const next = current.replace(pattern, () => {
      redactionApplied = true;
      return "[REDACTED]";
    });
    return next;
  }, value);

  return {
    value: sanitized.replace(/\s+/g, " ").trim(),
    redactionApplied
  };
}

function sanitizeMetadataValue(value: unknown): PromptTextSanitizationResult {
  if (typeof value === "string") return sanitizePromptText(value.slice(0, MAX_METADATA_STRING_LENGTH));

  if (typeof value === "number" || typeof value === "boolean" || value === null) {
    return {
      value: String(value),
      redactionApplied: false
    };
  }

  return {
    value: "[REDACTED_COMPLEX_METADATA]",
    redactionApplied: true
  };
}

/** Redacts sensitive prompt metadata and preserves only safe bounded values. */
export function redactPromptMetadata(metadata: Record<string, unknown> = {}): PromptMetadataRedactionResult {
  const safeMetadata: Record<string, unknown> = {};
  const redactedMetadataKeys: string[] = [];
  let redactionApplied = false;

  Object.entries(metadata).forEach(([key, value]) => {
    if (isSensitivePromptMetadataKey(key)) {
      redactedMetadataKeys.push(key);
      redactionApplied = true;
      return;
    }

    const sanitized = sanitizeMetadataValue(value);
    safeMetadata[key] = sanitized.value;
    redactionApplied ||= sanitized.redactionApplied;
  });

  return {
    metadata: safeMetadata,
    redactionApplied,
    redactedMetadataKeys
  };
}
