import http from 'node:http';
import { CSRF_HEADER } from '@bookmyboxcricket/shared';

export interface Principal {
  label: string;
  email: string;
  password: string;
  userId: string;
  /** The raw session cookie value. */
  token: string;
  csrfToken: string;
}

export interface RequestSpec {
  method: 'GET' | 'POST' | 'PATCH';
  path: string;
  principal: Principal | null;
  body?: unknown;
  /** e.g. "gzip", to measure compressed transfer size. Default: none. */
  acceptEncoding?: string;
  /** Leaves out the CSRF header a browser would send, to check that the API refuses such writes. */
  omitCsrf?: boolean;
}

export interface HttpResult {
  status: number;
  /** Wall time from sending the request to receiving the whole body. */
  ms: number;
  /** Bytes on the wire (compressed when the server compressed). */
  wireBytes: number;
  body: Buffer;
  headers: http.IncomingHttpHeaders;
}

const SESSION_COOKIE = 'byb_session';

/** Keep-alive HTTP client for the benchmark, so connection setup is not part of what is measured. */
export class HttpClient {
  private readonly agent = new http.Agent({ keepAlive: true, maxSockets: 128 });

  constructor(
    private readonly host: string,
    private readonly port: number,
    private readonly prefix: string,
  ) {}

  request(spec: RequestSpec): Promise<HttpResult> {
    const payload = spec.body === undefined ? undefined : Buffer.from(JSON.stringify(spec.body));
    const headers: Record<string, string> = {};
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = String(payload.length);
    }
    if (spec.principal) {
      headers.Cookie = `${SESSION_COOKIE}=${spec.principal.token}`;
      if (spec.method !== 'GET' && !spec.omitCsrf) headers[CSRF_HEADER] = spec.principal.csrfToken;
    }
    if (spec.acceptEncoding) headers['Accept-Encoding'] = spec.acceptEncoding;

    return new Promise((resolve, reject) => {
      const startedAt = performance.now();
      const req = http.request(
        { host: this.host, port: this.port, method: spec.method, path: `${this.prefix}${spec.path}`, headers, agent: this.agent },
        (res) => {
          const chunks: Buffer[] = [];
          let wireBytes = 0;
          res.on('data', (chunk: Buffer) => {
            chunks.push(chunk);
            wireBytes += chunk.length;
          });
          res.on('end', () =>
            resolve({
              status: res.statusCode ?? 0,
              ms: performance.now() - startedAt,
              wireBytes,
              body: Buffer.concat(chunks),
              headers: res.headers,
            }),
          );
          res.on('error', reject);
        },
      );
      req.on('error', reject);
      if (payload) req.write(payload);
      req.end();
    });
  }

  close(): void {
    this.agent.destroy();
  }
}
