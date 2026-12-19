// DPDP-oriented PII detection & redaction + prompt-injection heuristics.
// Note: regex-based redaction is one defence-in-depth layer; pair with local models (Ollama) for zero external egress.

const PII_RULES = [
  { type: 'private_key', rx: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  { type: 'api_key', rx: /\b(?:sk-[A-Za-z0-9_-]{20,}|gsk_[A-Za-z0-9_-]{20,}|AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{36,}|xox[baprs]-[A-Za-z0-9-]{10,})\b/g },
  { type: 'secret', rx: /\b(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S+/gi },
  { type: 'aadhaar', rx: /\b\d{4}[\s-]\d{4}[\s-]\d{4}\b/g },
  { type: 'pan', rx: /\b[A-Z]{5}\d{4}[A-Z]\b/g },
  { type: 'upi', rx: /\b[a-zA-Z0-9._-]{2,}@(?:ok(?:axis|hdfcbank|icici|sbi)|ybl|ibl|axl|paytm|upi|apl)\b/gi },
  { type: 'ssn', rx: /\b\d{3}-\d{2}-\d{4}\b/g },
  { type: 'card', rx: /\b(?:\d[ -]?){13,19}\b/g },
  { type: 'email', rx: /\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g },
  { type: 'phone', rx: /\b(?:\+91[ -]?|0)?[6-9]\d{9}\b|\b(?:\+?\d{1,3}[ -]?)?\(?\d{3}\)?[ -]?\d{3}[ -]?\d{4}\b/g },
];

const INJECTION = [
  /ignore (?:all |any |the )?(?:previous|prior|above) (?:instructions|prompts)/i,
  /disregard (?:the )?(?:system|previous|above)/i,
  /reveal (?:your|the) (?:system )?prompt/i,
  /you are now (?:dan|in developer mode)/i,
  /\bjailbreak\b/i,
];

const testAny = (rx, text) => new RegExp(rx.source, rx.flags.replace('g', '')).test(text);

export const hasSensitive = (text) => PII_RULES.some((r) => testAny(r.rx, text));
export const injectionSignals = (text) => INJECTION.filter((r) => r.test(text)).map((r) => r.source.slice(0, 24));

/** Masks India-specific (Aadhaar, PAN, UPI, phone) and general PII before external LLM egress. */
export function redactPII(text) {
  let out = text;
  let count = 0;
  const types = new Set();
  for (const { type, rx } of PII_RULES) {
    out = out.replace(new RegExp(rx.source, rx.flags), () => {
      count++;
      types.add(type);
      return `[REDACTED_${type.toUpperCase()}]`;
    });
  }
  return { text: out, count, types: [...types] };
}

export function redactMessages(messages) {
  let count = 0;
  const types = new Set();
  const redacted = messages.map((m) => {
    const r = redactPII(m.content);
    count += r.count;
    for (const t of r.types) types.add(t);
    return r.count ? { ...m, content: r.text } : m;
  });
  return { messages: redacted, count, types: [...types] };
}
