const SENSITIVE_KEYS = new Set([
  'accessToken',
  'access_token',
  'authorization',
  'cookie',
  'jwt',
  'password',
  'secret',
  'set-cookie',
  'token',
]);

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase();
  return (
    SENSITIVE_KEYS.has(key) ||
    SENSITIVE_KEYS.has(normalized) ||
    normalized.includes('password') ||
    normalized.includes('secret') ||
    normalized.includes('token')
  );
}

function maskValue(value: string): string {
  if (value.length <= 12) {
    return '*'.repeat(value.length);
  }

  return `${value.slice(0, 8)}...${value.slice(-4)}`;
}

function sanitizeSensitiveValue(key: string, value: unknown): unknown {
  const normalized = key.toLowerCase();

  if (normalized.includes('password') || normalized.includes('secret')) {
    return '[REDACTED]';
  }

  if (typeof value === 'string') {
    return maskValue(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) =>
      typeof item === 'string' ? maskValue(item) : '[REDACTED]',
    );
  }

  return '[REDACTED]';
}

export function sanitizeForLog(value: unknown): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitizeForLog(item));
  }

  if (typeof value !== 'object') {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>).map(([key, item]) => [
      key,
      isSensitiveKey(key)
        ? sanitizeSensitiveValue(key, item)
        : sanitizeForLog(item),
    ]),
  );
}

export function sanitizeUrlForLog(url: string): string {
  try {
    const parsed = new URL(url, 'http://localhost');

    for (const [key, value] of parsed.searchParams.entries()) {
      if (isSensitiveKey(key)) {
        parsed.searchParams.set(key, maskValue(value));
      }
    }

    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return url.replace(
      /([?&][^=]*(?:token|password|secret|authorization)[^=]*=)([^&]+)/gi,
      (_match, prefix: string, value: string) => `${prefix}${maskValue(value)}`,
    );
  }
}
