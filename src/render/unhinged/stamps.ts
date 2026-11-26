/** Giant comic stamps and the Overtime cut-in, as DOM over the canvas (no per-frame rasterising). */
const FLAVOUR = ['ドーン!', 'バーン!', 'キラキラ!', 'ワーッ!', 'ズドン!', 'ピカーッ!'];
const CHEERS: [number, string][] = [[5, 'NICE!!'], [10, 'WILD!!'], [15, 'BONKERS!!'], [20, 'UNREAL!!!']];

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

export class Stamps {
  private cutin: HTMLDivElement;
  private shown = new Set<number>();
  private flavour = 0;
  constructor(private root: HTMLElement) {
    this.cutin = document.createElement('div');
    this.cutin.className = 'cutin'; this.cutin.hidden = true;
    this.cutin.innerHTML = `<div class="cutin-band"><div class="cutin-face">${portrait}</div>
      <div class="cutin-words"><b>LAST CALL!</b><span>みんな、いくぞー!</span></div></div>`;
    root.append(this.cutin);
  }
  /** Shout a stamp. Tilt alternates so a burst of them reads as a pile, not a stack. */
  stamp(text: string, flavour?: string, kind = '') {
    const el = document.createElement('div');
    el.className = `stamp ${kind}`;
    const tilt = (this.flavour % 2 ? 1 : -1) * (4 + (this.flavour * 3) % 5);
    el.style.setProperty('--tilt', `${tilt}deg`);
    el.innerHTML = `<b>${text}</b><span>${flavour ?? FLAVOUR[this.flavour % FLAVOUR.length]}</span>`;
    this.flavour++;
    this.root.append(el);
    el.addEventListener('animationend', () => el.remove());
  }
  /** Cheer at hit-count milestones within a shot. */
  hits(count: number, overtime: boolean) {
    if (overtime) return;
    if (count === 0) { this.shown.clear(); return; }
    for (const [n, text] of CHEERS) if (count >= n && !this.shown.has(n)) { this.shown.add(n); this.stamp(text); }
  }
  overtime() {
    for (const el of this.root.querySelectorAll('.stamp')) el.remove();
    this.stamp('OVERTIME!!!', 'ラストチャンス!', 'big');
    this.cutin.hidden = false;
    this.cutin.classList.remove('go'); void this.cutin.offsetWidth; this.cutin.classList.add('go');
  }
  hideCutin() { this.cutin.hidden = true; }
}
