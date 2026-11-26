import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
it('defaults on and remembers both setting values across reloads', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  let { volley } = await import('./volley');
  expect(volley.enabled).toBe(true);
  volley.toggle(); expect(values.get('glowfall-volley')).toBe('0');
  vi.resetModules(); ({ volley } = await import('./volley'));
  expect(volley.enabled).toBe(false);
  volley.toggle(); expect(values.get('glowfall-volley')).toBe('1');
  vi.resetModules(); ({ volley } = await import('./volley'));
  expect(volley.enabled).toBe(true);
});
