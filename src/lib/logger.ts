const SECRET_KEYS = /api[_-]?key|authorization|password|secret|token|cookie/i;

export function redact(value: unknown): unknown {
  if (typeof value === "string") {
    return value
      .replace(/sk-[a-zA-Z0-9_-]+/g, "[redacted]")
      .replace(/Bearer\s+[A-Za-z0-9._-]+/gi, "Bearer [redacted]");
  }
  if (Array.isArray(value)) return value.map(redact);
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = SECRET_KEYS.test(k) ? "[redacted]" : redact(v);
    }
    return out;
  }
  return value;
}

export function log(level: "info" | "warn" | "error", message: string, data?: unknown) {
  const line = {
    level,
    message,
    data: data === undefined ? undefined : redact(data),
    at: new Date().toISOString(),
  };
  if (level === "error") console.error(JSON.stringify(line));
  else if (level === "warn") console.warn(JSON.stringify(line));
  else console.log(JSON.stringify(line));
}
