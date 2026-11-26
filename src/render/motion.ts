/**
 * Calm motion: no shake, no spinning rays, no HUD wobble, no zoom punches, no jitter. Follows
 * `prefers-reduced-motion` until the player toggles it (R), then the choice is saved on this cabinet.
 */
const KEY = 'glowfall-calm';
const saved = typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
const prefers = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const motion = {
  calm: saved === null ? prefers : saved === '1',
  toggle() {
    this.calm = !this.calm;
    localStorage.setItem(KEY, this.calm ? '1' : '0');
    apply();
  },
};
function apply() { if (typeof document !== 'undefined') document.documentElement.dataset.motion = motion.calm ? 'calm' : 'wild'; }
apply();
