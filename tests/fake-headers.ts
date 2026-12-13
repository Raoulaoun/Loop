// A stand-in for next/headers in tests: one cookie jar and one header set, shared by the
// server actions and guards a test calls, so sign-in, sessions and pending codes really work.

type Cookie = { name: string; value: string };
const jar = new Map<string, string>();
let headerValues: Record<string, string> = {};

export function resetFakeRequest(h: Record<string, string> = {}) {
  jar.clear();
  headerValues = { "user-agent": "Mozilla/5.0 (iPhone) Test", ...h };
}

export async function cookies() {
  return {
    get: (name: string): Cookie | undefined =>
      jar.has(name) ? { name, value: jar.get(name)! } : undefined,
    getAll: (): Cookie[] => [...jar].map(([name, value]) => ({ name, value })),
    has: (name: string) => jar.has(name),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  };
}

export async function headers() {
  return new Headers(headerValues);
}

export function setCookie(name: string, value: string) {
  jar.set(name, value);
}
