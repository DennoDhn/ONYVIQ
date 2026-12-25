/** HTTP access to the ONYVIQ server. Same origin, cookie session, JSON in and out. */

export class ApiError extends Error {
  constructor(
    /** 0 = the server could not be reached. */
    readonly status: number,
    readonly code: string,
    message: string,
    readonly fields: Record<string, string> = {},
    readonly waitMs?: number,
  ) {
    super(message);
  }
  /** Nothing is known about the result, or the server is briefly away: trying again makes sense. */
  get transient() {
    return this.status === 0 || this.status >= 500;
  }
}

/** Set by the session module: what happens when the server no longer accepts this session. */
export const sessionHooks = { onSignedOut: () => {}, onLocked: () => {} };

const TIMEOUT = 15_000;
const OFFLINE = 'Keine Verbindung zum Server. Bitte versuche es gleich noch einmal.';

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

export async function api<T = unknown>(method: Method, path: string, body?: unknown): Promise<T> {
  const raw = body instanceof Blob;
  let res: Response;
  let data: unknown;
  try {
    res = await fetch(`/api${path}`, {
      method,
      credentials: 'same-origin',
      cache: 'no-store',
      headers: body === undefined ? undefined : { 'content-type': raw ? body.type : 'application/json' },
      body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
      signal: AbortSignal.timeout(raw ? 60_000 : TIMEOUT),
    });
    data = res.headers.get('content-type')?.includes('json') ? await res.json() : undefined;
  } catch {
    throw new ApiError(0, 'network', OFFLINE);
  }
  if (res.ok) {
    // A captive portal or a wrong proxy answers with a page instead of data.
    if (data === undefined) throw new ApiError(0, 'network', OFFLINE);
    return data as T;
  }
  const e = (data ?? {}) as { error?: string; message?: string; fields?: Record<string, string>; waitMs?: number };
  const err = new ApiError(res.status, e.error ?? 'error', e.message ?? (res.status >= 500 ? 'Der Server ist gerade nicht erreichbar.' : 'Das hat nicht geklappt.'), e.fields, e.waitMs);
  if (res.status === 401 && err.code === 'unauthorized') sessionHooks.onSignedOut();
  if (res.status === 403 && err.code === 'locked') sessionHooks.onLocked();
  throw err;
}

export const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Das hat nicht geklappt.');
