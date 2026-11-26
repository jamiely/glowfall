const KEY = 'glowfall-volley';
const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);

/** Cabinet preference; the core stays independent of browser storage. */
export const volley = {
  enabled: saved !== '0',
  toggle() {
    this.enabled = !this.enabled;
    localStorage.setItem(KEY, this.enabled ? '1' : '0');
  },
};
