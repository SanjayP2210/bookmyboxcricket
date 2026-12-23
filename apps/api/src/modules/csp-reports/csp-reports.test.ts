import { afterEach, describe, expect, it, vi } from 'vitest';
import { useTestApp } from '../../test/helpers.js';
import { CSP_REPORT_RATE_LIMIT } from './csp-reports.routes.js';
import { normalizeCspReports, scrubUrl } from './csp-reports.service.js';

const { baseUrl } = useTestApp();

afterEach(() => {
  vi.restoreAllMocks();
});

const post = (body: unknown, contentType: string) =>
  fetch(`${baseUrl()}/csp-report`, {
    method: 'POST',
    headers: { 'Content-Type': contentType },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });

/** The `csp.violation` lines written to the log during a test. */
function violationsLogged(spy: { mock: { calls: unknown[][] } }): Record<string, unknown>[] {
  return spy.mock.calls
    .map((call): Record<string, unknown> => JSON.parse(String(call[0])) as Record<string, unknown>)
    .filter((line) => line.event === 'csp.violation');
}

const legacy = {
  'csp-report': {
    'document-uri': 'https://bookmyboxcricket.vercel.app/customers?search=9876543210#frag',
    'blocked-uri': 'https://evil.example.com/x.js?token=secret123',
    'violated-directive': 'script-src-elem',
    'effective-directive': 'script-src-elem',
    disposition: 'report',
    'source-file': 'https://bookmyboxcricket.vercel.app/assets/index-abc.js?v=1',
    'line-number': 12,
    'original-policy': "default-src 'self'",
  },
};

const reporting = [
  {
    type: 'csp-violation',
    url: 'https://bookmyboxcricket.vercel.app/sites/boundarybox',
    body: { documentURL: 'https://bookmyboxcricket.vercel.app/sites/boundarybox?utm=1', blockedURL: 'inline', effectiveDirective: 'style-src-elem', disposition: 'report' },
  },
  { type: 'network-error', body: { phase: 'dns' } },
];

describe('normalising reports', () => {
  it('reads the legacy report-uri format, dropping query strings, fragments and the policy text', () => {
    expect(normalizeCspReports(legacy)).toEqual([
      {
        documentUri: 'https://bookmyboxcricket.vercel.app/customers',
        blockedUri: 'https://evil.example.com/x.js',
        directive: 'script-src-elem',
        disposition: 'report',
        sourceFile: 'https://bookmyboxcricket.vercel.app/assets/index-abc.js',
        lineNumber: 12,
      },
    ]);
  });

  it('reads the Reporting API format and ignores other report types', () => {
    const [only, ...rest] = normalizeCspReports(reporting);
    expect(rest).toEqual([]);
    expect(only).toMatchObject({ documentUri: 'https://bookmyboxcricket.vercel.app/sites/boundarybox', blockedUri: 'inline', directive: 'style-src-elem' });
  });

  it('keeps non-URL sources as keywords and survives junk', () => {
    expect(scrubUrl('data:image/png;base64,AAAA')).toBe('data');
    expect(scrubUrl('EVAL')).toBe('eval');
    expect(scrubUrl('chrome-extension://abc/x.js')).toBe('chrome-extension');
    expect(scrubUrl('not a url')).toBeNull();
    expect(scrubUrl(42)).toBeNull();
    for (const junk of [null, undefined, 'text', 7, [], {}, [null, 1], { 'csp-report': 'x' }]) expect(() => normalizeCspReports(junk)).not.toThrow();
    expect(normalizeCspReports(Array.from({ length: 50 }, () => reporting[0]))).toHaveLength(10);
    expect(scrubUrl(`https://a.example.com/${'x'.repeat(500)}`)?.length).toBeLessThanOrEqual(200);
  });
});

describe('POST /csp-report', { timeout: 60_000 }, () => {
  it('logs each violation once, scrubbed, and answers 204 with an empty body, with no session', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    for (const [body, type] of [
      [legacy, 'application/csp-report'],
      [reporting, 'application/reports+json'],
      [legacy, 'application/json'],
    ] as const) {
      const response = await post(body, type);
      expect(response.status, type).toBe(204);
      expect(await response.text()).toBe('');
    }
    const lines = violationsLogged(warn);
    expect(lines).toHaveLength(3);
    expect(lines[0]).toMatchObject({ level: 'warn', directive: 'script-src-elem', blockedUri: 'https://evil.example.com/x.js' });
    expect(JSON.stringify(lines)).not.toMatch(/9876543210|secret123|utm=1|search=|token=/);
  });

  it('answers 204 and logs nothing for garbage, other report types and malformed JSON', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect((await post('{"not": "a report"}', 'application/csp-report')).status).toBe(204);
    expect((await post([{ type: 'deprecation', body: {} }], 'application/reports+json')).status).toBe(204);
    expect((await post('', 'application/reports+json')).status).toBe(204);
    // Malformed JSON is a client error like anywhere else in the API, and still logs no violation.
    expect((await post('{broken', 'application/csp-report')).status).toBe(400);
    expect(violationsLogged(warn)).toEqual([]);
  });

  it('refuses a large body, and counts requests per address', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const huge = await post({ 'csp-report': { 'blocked-uri': 'x'.repeat(20_000) } }, 'application/csp-report');
    expect(huge.status).toBeGreaterThanOrEqual(400);
    expect(huge.status).toBeLessThan(500);

    // One request was already counted above; the rest of the budget goes through, then 429.
    let limited = 0;
    for (let i = 0; i < CSP_REPORT_RATE_LIMIT.limit + 1; i += 1) {
      if ((await post(legacy, 'application/csp-report')).status === 429) limited += 1;
    }
    expect(limited).toBeGreaterThanOrEqual(1);
  });
});
