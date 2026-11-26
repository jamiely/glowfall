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
 * A round cannon critter: the snout is the barrel, so it spits the ball where it looks. It puffs and recoils on
 * fire and cries when a ball drains. The group pivots on its head; the snout points down the aim.
 */
export function makeLauncher() {
  const draw = (face: LauncherFace): Draw => g => {
    const puff = face === 'puff';
    g.beginPath(); g.roundRect(92, 170, 72, 190, 26); inked(g, '#ff5f8f', 12);
    g.beginPath(); g.roundRect(80, 316, 96, 46, 18); inked(g, '#ffd64a', 12);
    g.beginPath(); g.arc(128, 140, puff ? 112 : 104, 0, Math.PI * 2); inked(g, '#ffd64a', 14);
    g.fillStyle = '#ff8fb0';
    g.beginPath(); g.ellipse(58, 176, puff ? 30 : 22, 14, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(198, 176, puff ? 30 : 22, 14, 0, 0, Math.PI * 2); g.fill();
    for (const x of [86, 170]) {
      if (puff) stroke(g, 10, () => { g.moveTo(x - 24, 120); g.lineTo(x + (x < 128 ? 12 : -12), 132); g.lineTo(x - 24 + 48 * (x < 128 ? 0 : 1), 144); });
      else if (face === 'sad') {
        stroke(g, 10, () => { g.arc(x, 140, 22, Math.PI * 1.1, Math.PI * 1.9); });
        g.beginPath(); g.moveTo(x - 4, 150); g.quadraticCurveTo(x - 22, 196, x - 4, 204); g.quadraticCurveTo(x + 14, 196, x - 4, 150); inked(g, '#8fd3ff', 6);
      } else {
        ellipse(g, x, 128, 28, 30, '#fffaf0');
        dot(g, x, 144, 13);
      }
    }
    if (face === 'sad') stroke(g, 9, () => { g.moveTo(58, 92); g.lineTo(104, 78); g.moveTo(198, 92); g.lineTo(152, 78); });
    else stroke(g, 9, () => { g.moveTo(62, 82); g.lineTo(104, 92); g.moveTo(194, 82); g.lineTo(152, 92); });
    g.beginPath(); g.moveTo(108, 42); g.quadraticCurveTo(120, 2, 138, 38); g.quadraticCurveTo(160, 6, 156, 48); inked(g, '#ff5f8f', 9);
  };
  const faces = new Faces<LauncherFace>({ calm: texture(256, 384, draw('calm')), puff: texture(256, 384, draw('puff')), sad: texture(256, 384, draw('sad')) }, 'calm', 1.05, 1.575);
  faces.mesh.position.set(0, -0.12, 0.3);
  return faces;
}

export type CatcherFace = 'grin' | 'gulp' | 'gasp';
/** A grinning bowl that waddles along the floor, gulps a caught ball and gasps at a near miss. */
export function makeCatcher(width: number) {
  const draw = (face: CatcherFace): Draw => g => {
    g.beginPath();
    g.moveTo(14, 30); g.lineTo(498, 30); g.quadraticCurveTo(470, 178, 256, 178); g.quadraticCurveTo(42, 178, 14, 30); g.closePath();
    inked(g, '#5fe0b4', 14);
    g.beginPath(); g.roundRect(6, 16, 500, 30, 14); inked(g, '#fffaf0', 12);
    g.fillStyle = '#ff8fb0';
    g.beginPath(); g.ellipse(120, 118, face === 'gulp' ? 36 : 26, 14, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(392, 118, face === 'gulp' ? 36 : 26, 14, 0, 0, Math.PI * 2); g.fill();
    for (const x of [178, 334]) {
      if (face === 'gulp') stroke(g, 9, () => { g.arc(x, 100, 16, Math.PI * 1.1, Math.PI * 1.9); });
      else if (face === 'gasp') { ellipse(g, x, 88, 22, 26, '#fffaf0', 7); dot(g, x, 92, 7); }
      else { g.fillStyle = INK; g.beginPath(); g.ellipse(x, 92, 14, 19, 0, 0, Math.PI * 2); g.fill(); dot(g, x + 4, 85, 5, '#fff'); }
    }
    if (face === 'gulp') stroke(g, 9, () => { g.moveTo(226, 132); g.quadraticCurveTo(256, 148, 286, 132); });
    else if (face === 'gasp') ellipse(g, 256, 136, 22, 26, '#c42248', 8);
    else { g.beginPath(); g.moveTo(210, 120); g.quadraticCurveTo(256, 166, 302, 120); g.closePath(); inked(g, '#c42248', 9); }
  };
  const faces = new Faces<CatcherFace>({ grin: texture(512, 192, draw('grin')), gulp: texture(512, 192, draw('gulp')), gasp: texture(512, 192, draw('gasp')) }, 'grin', width * 1.05, width * 0.39);
  faces.mesh.position.set(0, -0.05, 0);
  return faces;
}
