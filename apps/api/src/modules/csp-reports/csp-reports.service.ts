/**
 * Content-Security-Policy violation reports. Browsers POST them (in report-only mode too) so a policy can be tried
 * without breaking anything. Reports come from anyone, so they are treated as untrusted text: only a few fields are
 * kept, URLs lose their query string and fragment (they can hold tokens or search terms), and everything is cut short.
 */

export interface CspViolation {
  /** The page that was loading, without query or fragment. */
  documentUri: string | null;
  /** What was blocked: a URL without query or fragment, or a keyword such as `inline`, `eval` or `data`. */
  blockedUri: string | null;
  /** The directive that was violated, e.g. `img-src`. */
  directive: string | null;
  /** `report` (report-only policy) or `enforce`. */
  disposition: string | null;
  sourceFile: string | null;
  lineNumber: number | null;
}

const MAX_VIOLATIONS_PER_REPORT = 10;
const MAX_TEXT = 200;
const KEYWORDS = new Set(['inline', 'eval', 'self', 'data', 'blob', 'wasm-eval', 'trusted-types-policy', 'trusted-types-sink']);

const asRecord = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

const text = (value: unknown): string | null => (typeof value === 'string' && value !== '' ? value.slice(0, MAX_TEXT) : null);

/** A URL's origin and path only. Keeps the keywords browsers use for non-URL sources. Null if it is neither. */
export function scrubUrl(value: unknown): string | null {
  const raw = text(value);
  if (raw === null) return null;
  const lower = raw.toLowerCase();
  if (KEYWORDS.has(lower)) return lower;
  if (lower.startsWith('data:')) return 'data';
  if (lower.startsWith('blob:')) return 'blob';
  try {
    const url = new URL(raw);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return url.protocol.slice(0, -1);
    return `${url.origin}${url.pathname}`.slice(0, MAX_TEXT);
  } catch {
    return null;
  }
}

const pick = (source: Record<string, unknown>, ...keys: string[]): unknown => keys.map((key) => source[key]).find((value) => value !== undefined);

function fromFields(fields: Record<string, unknown>): CspViolation {
  const line = pick(fields, 'lineNumber', 'line-number');
  return {
    documentUri: scrubUrl(pick(fields, 'documentURL', 'document-uri', 'documentUri')),
    blockedUri: scrubUrl(pick(fields, 'blockedURL', 'blocked-uri', 'blockedUri')),
    directive: text(pick(fields, 'effectiveDirective', 'effective-directive', 'violated-directive', 'violatedDirective')),
    disposition: text(pick(fields, 'disposition')),
    sourceFile: scrubUrl(pick(fields, 'sourceFile', 'source-file')),
    lineNumber: typeof line === 'number' && Number.isFinite(line) ? Math.trunc(line) : null,
  };
}

/**
 * The violations in a request body, in either format: the legacy `{ "csp-report": { ... } }` (report-uri) or the
 * Reporting API's `[{ "type": "csp-violation", "body": { ... } }]` (report-to). Anything else yields nothing.
 */
export function normalizeCspReports(body: unknown): CspViolation[] {
  const record = asRecord(body);
  if ('csp-report' in record) return [fromFields(asRecord(record['csp-report']))];
  const entries = Array.isArray(body) ? body : [body];
  return entries
    .map(asRecord)
    .filter((entry) => entry.type === 'csp-violation')
    .slice(0, MAX_VIOLATIONS_PER_REPORT)
    .map((entry) => fromFields(asRecord(entry.body)));
}
