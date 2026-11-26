/**
 * Comic shouts, the Overtime cut-in and the level wipe, as DOM over the canvas (CSS animations; nothing is
 * re-rasterised per frame). A shout takes at most about 15% of the field and 1 s, on the half away from the ball.
 */
const FLAVOUR = ['ドーン!', 'バーン!', 'キラキラ!', 'ワーッ!', 'ズドン!', 'ピカーッ!'];
const CHEERS: [number, string][] = [[5, 'NICE!!'], [10, 'WILD!!'], [15, 'BONKERS!!'], [20, 'UNREAL!!!']];
/** Field rows (y, in field units) a shout is centred on: upper or lower half. */
const ROWS = { upper: 3.6, lower: 9.4 };
const HALF_HEIGHT = 1.2;
export const SHOUT_SECONDS = 1;

const portrait = `<svg viewBox="0 0 200 200" aria-hidden="true">
  <g stroke="#2b1533" stroke-width="7" stroke-linejoin="round">
    <path d="M58 52 L44 10 L80 40 Z M142 52 L156 10 L120 40 Z" fill="#ffd64a"/>
    <circle cx="100" cy="108" r="78" fill="#ffd64a"/>
    <ellipse cx="70" cy="92" rx="22" ry="28" fill="#fffaf0"/><ellipse cx="130" cy="92" rx="22" ry="28" fill="#fffaf0"/>
    <path d="M40 58 L88 70 M160 58 L112 70" stroke-linecap="round" stroke-width="10"/>
    <path d="M52 128 Q100 210 148 128 Z" fill="#c42248"/>
  </g>
  <circle cx="74" cy="98" r="7" fill="#2b1533"/><circle cx="126" cy="98" r="7" fill="#2b1533"/>
  <path d="M74 150 Q100 136 126 150 Q100 182 74 150 Z" fill="#ff8fb0"/>
  <ellipse cx="38" cy="120" rx="12" ry="8" fill="#ff8fb0"/><ellipse cx="162" cy="120" rx="12" ry="8" fill="#ff8fb0"/>
</svg>`;

export class Shouts {
  private cutin: HTMLDivElement;
  private wipe: HTMLDivElement;
  private tallyEl: HTMLDivElement;
  private tallyScoreEl: HTMLElement;
  private tallyShown = -1;
  private shown = new Set<number>();
  private flavour = 0;
  /** The field band the live shout covers, for keeping popups clear of it. */
  band: { y: number; until: number } | null = null;
  /** A power or FREE BALL! stamp holds the field this long before a hit cheer may replace it. */
  private heldUntil = 0;
  constructor(private root: HTMLElement) {
    this.cutin = document.createElement('div');
    this.cutin.className = 'cutin'; this.cutin.hidden = true;
    this.cutin.innerHTML = `<div class="cutin-band"><div class="cutin-face">${portrait}</div>
      <div class="cutin-words"><b>LAST CALL!</b><span>みんな、いくぞー!</span></div></div>`;
    this.wipe = document.createElement('div');
    this.wipe.className = 'wipe'; this.wipe.hidden = true;
    this.wipe.innerHTML = '<b>NEXT!!</b><span>つぎ、いくぞー!</span>';
    this.wipe.addEventListener('animationend', () => { this.wipe.hidden = true; });
    this.tallyEl = document.createElement('div');
    this.tallyEl.className = 'tally'; this.tallyEl.hidden = true;
    this.tallyEl.innerHTML = '<strong></strong><ul></ul>';
    this.tallyScoreEl = this.tallyEl.querySelector('strong')!;
    root.append(this.cutin, this.wipe, this.tallyEl);
  }
  /** Shout on the half of the field away from `ballY` (field units, y down). */
  shout(text: string, ballY: number, now: number, flavour?: string, kind = '', at?: number) {
    for (const el of this.root.querySelectorAll('.shout')) el.remove();
    const y = at ?? (ballY < 6.5 ? ROWS.lower : ROWS.upper);
    const el = document.createElement('div');
    el.className = `shout ${kind}`;
    const tilt = (this.flavour % 2 ? 1 : -1) * (4 + (this.flavour * 3) % 5);
    el.style.setProperty('--tilt', `${tilt}deg`);
    el.style.setProperty('--len', String(Math.max(5, text.length)));
    el.style.top = `${y / 13 * 100}%`;
    el.innerHTML = `<b>${text}</b><span>${flavour ?? FLAVOUR[this.flavour % FLAVOUR.length]}</span>`;
    this.flavour++;
    this.root.append(el);
    el.addEventListener('animationend', e => { if (e.target === el) el.remove(); });
    this.band = { y, until: now + SHOUT_SECONDS * (kind.includes('party') ? 2 : 1) };
  }
  /** Cheer at hit-count milestones within a shot. Returns true when a new tier fired. */
  /** A stamp that must be seen: hit cheers wait until it has had about 0.6 s. */
  stamp(text: string, ballY: number, now: number) {
    this.shout(text, ballY, now);
    this.heldUntil = now + 0.6;
  }
  hits(count: number, ballY: number, now: number): boolean {
    if (count === 0) { this.shown.clear(); return false; }
    if (now < this.heldUntil) return false;
    for (const [n, text] of CHEERS) if (count >= n && !this.shown.has(n)) {
      this.shown.add(n); this.shout(text, ballY, now); return n >= 10;
    }
    return false;
  }
  overtime(ballY: number, now: number) {
    this.shown.add(5).add(10).add(15).add(20);
    // Both go on the half away from the ball: the cut-in on the outer edge, the stamp nearer the middle.
    const low = ballY < 6.5;
    this.shout('OVERTIME!!!', ballY, now, 'ラストチャンス!', 'big', low ? 7.9 : 4.6);
    this.cutin.classList.toggle('low', low);
    this.cutin.hidden = false;
    this.cutin.classList.remove('go'); void this.cutin.offsetWidth; this.cutin.classList.add('go');
  }
  hideCutin() { this.cutin.hidden = true; }
  /** Moves a world-space popup's field y out of the live shout's band. */
  clear(y: number, now: number) {
    const band = this.band;
    if (!band || now > band.until || Math.abs(y - band.y) > HALF_HEIGHT) return y;
    return y < band.y ? band.y - HALF_HEIGHT : band.y + HALF_HEIGHT;
  }
  /** The clear tally: the score counting up, with the lines that pay into it. */
  tally(lines: string[]) {
    this.tallyEl.querySelector('ul')!.innerHTML = lines.map((line, i) => `<li style="--i:${i}">${line}</li>`).join('');
    this.tallyShown = -1;
    this.tallyEl.hidden = false;
    this.tallyEl.classList.remove('go'); void this.tallyEl.offsetWidth; this.tallyEl.classList.add('go');
  }
  tallyScore(score: number) {
    if (score === this.tallyShown) return;
    this.tallyShown = score;
    this.tallyScoreEl.textContent = String(score).padStart(7, '0');
  }
  levelWipe() {
    this.wipe.hidden = false;
    this.wipe.classList.remove('go'); void this.wipe.offsetWidth; this.wipe.classList.add('go');
  }
  reset() {
    for (const el of this.root.querySelectorAll('.shout')) el.remove();
    this.band = null; this.heldUntil = 0; this.shown.clear(); this.hideCutin(); this.tallyEl.hidden = true;
  }
}
