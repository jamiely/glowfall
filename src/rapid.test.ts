import { afterEach, expect, it, vi } from 'vitest';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });
it('defaults on and remembers both setting values across reloads', async () => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) });
  let { rapid } = await import('./rapid');
  expect(rapid.enabled).toBe(true);
  rapid.toggle(); expect(values.get('glowfall-rapid')).toBe('0');
  vi.resetModules(); ({ rapid } = await import('./rapid'));
  expect(rapid.enabled).toBe(false);
  rapid.toggle(); expect(values.get('glowfall-rapid')).toBe('1');
  vi.resetModules(); ({ rapid } = await import('./rapid'));
  expect(rapid.enabled).toBe(true);
});
