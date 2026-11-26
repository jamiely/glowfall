import * as THREE from 'three';

const INK = '#2b1533';
type Draw = (g: CanvasRenderingContext2D) => void;

function texture(width: number, height: number, draw: Draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d')!);
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  return map;
}
function inked(g: CanvasRenderingContext2D, fill: string, width = 10) {
  g.fillStyle = fill; g.fill(); g.lineWidth = width; g.strokeStyle = INK; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
}
function ellipse(g: CanvasRenderingContext2D, x: number, y: number, rx: number, ry: number, fill: string, width = 9) {
  g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); inked(g, fill, width);
}
function dot(g: CanvasRenderingContext2D, x: number, y: number, r: number, fill = INK) {
  g.fillStyle = fill; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill();
}
function stroke(g: CanvasRenderingContext2D, width: number, path: () => void) {
  g.lineWidth = width; g.strokeStyle = INK; g.lineCap = 'round'; g.beginPath(); path(); g.stroke();
}

/** A sprite whose face is swapped between pre-drawn textures: nothing is re-rasterised while playing. */
class Faces<K extends string> {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private current: K;
  constructor(private maps: Record<K, THREE.Texture>, start: K, w: number, h: number) {
    this.current = start;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: maps[start], transparent: true, depthWrite: false }));
  }
  set(face: K) { if (face !== this.current) { this.current = face; this.mesh.material.map = this.maps[face]; } }
}

export type LauncherFace = 'calm' | 'puff' | 'sad';
/**
 * A gumball-machine space critter: a candy-glass dome head full of gumballs on a pink rocket snout that is the
 * barrel, so it spits the comet where it looks. It puffs and recoils on fire and cries when a comet drains. The group
 * pivots on its head; the snout points down the aim.
 */
export function makeLauncher() {
  const draw = (face: LauncherFace): Draw => g => {
    const puff = face === 'puff';
    // Snout: a striped rocket nozzle.
    g.beginPath(); g.roundRect(94, 176, 68, 176, 24); inked(g, '#ff8fb0', 12);
    g.save(); g.beginPath(); g.roundRect(94, 176, 68, 176, 24); g.clip();
    g.fillStyle = '#fff6de'; for (let y = 190; y < 360; y += 40) { g.beginPath(); g.moveTo(94, y); g.lineTo(162, y - 22); g.lineTo(162, y - 6); g.lineTo(94, y + 16); g.fill(); }
    g.restore();
    g.beginPath(); g.roundRect(80, 316, 96, 46, 18); inked(g, '#c9a8ff', 12);
    // Antenna with a star.
    stroke(g, 8, () => { g.moveTo(128, 46); g.lineTo(128, 14); });
    g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 9 : 20; g.lineTo(128 + Math.cos(a) * r, 14 + Math.sin(a) * r); } g.closePath(); inked(g, '#ffd64a', 6);
    // Glass dome head full of gumballs.
    const R = puff ? 112 : 104;
    g.beginPath(); g.arc(128, 140, R, 0, Math.PI * 2); inked(g, '#ffe7f3', 14);
    g.save(); g.beginPath(); g.arc(128, 140, R - 8, 0, Math.PI * 2); g.clip();
    for (const [x, y, c] of [[60, 210, '#a5e496'], [110, 222, '#ffd64a'], [160, 214, '#c9a8ff'], [205, 196, '#ff8fb0'], [84, 60, '#ffd64a'], [176, 62, '#a5e496']] as const) {
      g.beginPath(); g.arc(x, y, 26, 0, Math.PI * 2); g.fillStyle = c; g.fill();
    }
    g.restore();
    g.fillStyle = '#ffffffaa'; g.beginPath(); g.ellipse(82, 82, 26, 12, -0.6, 0, Math.PI * 2); g.fill();
    g.fillStyle = '#ff8fb0';
    g.beginPath(); g.ellipse(58, 170, puff ? 30 : 22, 14, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(198, 170, puff ? 30 : 22, 14, 0, 0, Math.PI * 2); g.fill();
    for (const x of [92, 164]) {
      if (puff) stroke(g, 10, () => { g.moveTo(x - 22, 116); g.lineTo(x + (x < 128 ? 14 : -14), 130); g.lineTo(x - 22 + 44 * (x < 128 ? 0 : 1), 144); });
      else if (face === 'sad') {
        stroke(g, 10, () => { g.arc(x, 138, 22, Math.PI * 1.1, Math.PI * 1.9); });
        g.beginPath(); g.moveTo(x - 4, 148); g.quadraticCurveTo(x - 22, 194, x - 4, 202); g.quadraticCurveTo(x + 14, 194, x - 4, 148); inked(g, '#8fd3ff', 6);
      } else { ellipse(g, x, 126, 26, 30, '#fffaf0'); dot(g, x, 140, 12); dot(g, x + 5, 134, 4, '#fff'); }
    }
    if (face === 'sad') stroke(g, 9, () => { g.moveTo(66, 92); g.lineTo(108, 80); g.moveTo(190, 92); g.lineTo(148, 80); });
    else stroke(g, 9, () => { g.moveTo(68, 84); g.lineTo(108, 94); g.moveTo(188, 84); g.lineTo(148, 94); });
    if (puff) ellipse(g, 128, 190, 20, 22, '#c42248', 8);
    else if (face !== 'sad') stroke(g, 8, () => { g.arc(128, 172, 18, 0.2, Math.PI - 0.2); });
  };
  const faces = new Faces<LauncherFace>({ calm: texture(256, 384, draw('calm')), puff: texture(256, 384, draw('puff')), sad: texture(256, 384, draw('sad')) }, 'calm', 1.05, 1.575);
  faces.mesh.position.set(0, -0.12, 0.3);
  return faces;
}

export type CatcherFace = 'grin' | 'gulp' | 'gasp';
/** A little UFO critter carrying a candy dish: it waddles along the floor, gulps a caught comet, gasps at a near miss. */
export function makeCatcher(width: number) {
  const draw = (face: CatcherFace): Draw => g => {
    // Saucer rim underneath, with blinking candy lights.
    g.beginPath(); g.ellipse(256, 150, 236, 34, 0, 0, Math.PI * 2); inked(g, '#c9a8ff', 12);
    for (let i = 0; i < 7; i++) dot(g, 70 + i * 62, 154, 11, ['#ffd64a', '#ff8fb0', '#a5e496'][i % 3]);
    // Dish bowl: the catching part.
    g.beginPath();
    g.moveTo(22, 30); g.lineTo(490, 30); g.quadraticCurveTo(466, 150, 256, 150); g.quadraticCurveTo(46, 150, 22, 30); g.closePath();
    inked(g, '#a5e496', 14);
    g.save(); g.clip(); g.fillStyle = '#fff6de';
    for (let x = -40; x < 520; x += 56) { g.beginPath(); g.moveTo(x, 30); g.lineTo(x + 26, 30); g.lineTo(x + 66, 150); g.lineTo(x + 40, 150); g.fill(); }
    g.restore();
    g.beginPath(); g.moveTo(22, 30); g.lineTo(490, 30); g.quadraticCurveTo(466, 150, 256, 150); g.quadraticCurveTo(46, 150, 22, 30); g.closePath();
    g.lineWidth = 14; g.strokeStyle = INK; g.stroke();
    g.beginPath(); g.roundRect(10, 14, 492, 30, 14); inked(g, '#ff8fb0', 12);
    g.fillStyle = '#ff8fb0';
    g.beginPath(); g.ellipse(132, 104, face === 'gulp' ? 34 : 24, 13, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(380, 104, face === 'gulp' ? 34 : 24, 13, 0, 0, Math.PI * 2); g.fill();
    for (const x of [190, 322]) {
      if (face === 'gulp') stroke(g, 9, () => { g.arc(x, 90, 16, Math.PI * 1.1, Math.PI * 1.9); });
      else if (face === 'gasp') { ellipse(g, x, 80, 22, 26, '#fffaf0', 7); dot(g, x, 84, 7); }
      else { g.fillStyle = INK; g.beginPath(); g.ellipse(x, 82, 14, 19, 0, 0, Math.PI * 2); g.fill(); dot(g, x + 4, 75, 5, '#fff'); }
    }
    if (face === 'gulp') stroke(g, 9, () => { g.moveTo(226, 118); g.quadraticCurveTo(256, 134, 286, 118); });
    else if (face === 'gasp') ellipse(g, 256, 120, 20, 22, '#c42248', 8);
    else { g.beginPath(); g.moveTo(214, 106); g.quadraticCurveTo(256, 146, 298, 106); g.closePath(); inked(g, '#c42248', 9); }
  };
  const faces = new Faces<CatcherFace>({ grin: texture(512, 192, draw('grin')), gulp: texture(512, 192, draw('gulp')), gasp: texture(512, 192, draw('gasp')) }, 'grin', width * 1.05, width * 0.39);
  faces.mesh.position.set(0, -0.05, 0);
  return faces;
}
