// Muss in jeder Testdatei als Erstes importiert werden.
// Kleiner Ersatz für die Browser-Funktionen, die der Code braucht.
const store = new Map<string, string>();
const localStorageStub = {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, String(value)),
  removeItem: (key: string) => void store.delete(key),
  clear: () => store.clear(),
};
Object.assign(globalThis, {
  localStorage: localStorageStub,
  window: {
    addEventListener() {},
    location: { href: 'http://localhost/' },
    localStorage: localStorageStub,
  },
  // Keine Live-Verbindung im Test
  EventSource: class {
    addEventListener() {}
    close() {}
  },
});

export interface FakeRequest {
  method: string;
  path: string;
  headers: Headers;
  body: any;
}
type Handler = (
  req: FakeRequest,
) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;

let handler: Handler | null = null;
export const requests: FakeRequest[] = [];

/** Nachgebauter Server. Ohne ihn schlägt jeder Netzwerkzugriff fehl. */
export function useFakeServer(next: Handler | null) {
  handler = next;
  requests.length = 0;
}

// Sicherheitsnetz: Tests erreichen niemals den echten Server.
globalThis.fetch = (async (input: any, init: any = {}) => {
  const url = new URL(typeof input === 'string' ? input : input.url);
  if (!handler) throw new Error(`Netzwerkzugriff im Test verboten: ${url.pathname}`);
  const req: FakeRequest = {
    method: (init.method || 'GET').toUpperCase(),
    path: url.pathname,
    headers: new Headers(init.headers),
    body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
  };
  requests.push(req);
  const res = await handler(req);
  return new Response(res.body === undefined ? null : JSON.stringify(res.body), {
    status: res.status,
    headers: { 'Content-Type': 'application/json' },
  });
}) as typeof fetch;

export const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export function fakeToken(id: string): string {
  const payload = Buffer.from(JSON.stringify({ id, exp: 4e9, type: 'auth' })).toString('base64url');
  return `h.${payload}.s`;
}
