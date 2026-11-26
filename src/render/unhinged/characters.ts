import * as THREE from 'three';

const INK = '#2b1533';

function canvasTexture(width: number, height: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width; canvas.height = height;
  draw(canvas.getContext('2d')!);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}
function inked(g: CanvasRenderingContext2D, fill: string, width = 10) {
  g.fillStyle = fill; g.fill(); g.lineWidth = width; g.strokeStyle = INK; g.lineJoin = 'round'; g.stroke();
}
function sprite(texture: THREE.Texture, w: number, h: number) {
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false }));
}

/** A round cannon critter: the barrel is its snout, so it "spits" the ball where it looks. Drawn once. */
export function makeLauncher() {
  const group = new THREE.Group();
  const body = (mood: 'calm' | 'puff') => canvasTexture(256, 384, g => {
    // Snout / barrel pointing down (towards +y in canvas).
    g.beginPath(); g.roundRect(92, 170, 72, 190, 26); inked(g, '#ff5f8f', 12);
    g.beginPath(); g.roundRect(80, 316, 96, 46, 18); inked(g, '#ffd64a', 12);
    g.beginPath(); g.arc(128, 140, 104, 0, Math.PI * 2); inked(g, '#ffd64a', 14);
    g.fillStyle = '#ff8fb0';
    g.beginPath(); g.ellipse(58, 176, 22, 14, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(198, 176, 22, 14, 0, 0, Math.PI * 2); g.fill();
    for (const x of [86, 170]) {
      g.beginPath(); g.ellipse(x, 128, 28, mood === 'puff' ? 34 : 30, 0, 0, Math.PI * 2); inked(g, '#fffaf0', 9);
      g.fillStyle = INK; g.beginPath(); g.arc(x, 144, mood === 'puff' ? 9 : 13, 0, Math.PI * 2); g.fill();
    }
    g.lineWidth = 9; g.strokeStyle = INK; g.lineCap = 'round';
    g.beginPath(); g.moveTo(62, 82); g.lineTo(104, 92); g.moveTo(194, 82); g.lineTo(152, 92); g.stroke();
    // Tuft on top.
    g.beginPath(); g.moveTo(108, 42); g.quadraticCurveTo(120, 2, 138, 38); g.quadraticCurveTo(160, 6, 156, 48); inked(g, '#ff5f8f', 9);
  });
  const mesh = sprite(body('calm'), 1.05, 1.575);
  mesh.position.set(0, -0.12, 0.3); // pivot on the head, snout points down the aim
  group.add(mesh);
  return group;
}

/** A grinning bowl that waddles along the floor. */
export function makeCatcher(width: number) {
  const tex = canvasTexture(512, 192, g => {
    g.beginPath();
    g.moveTo(14, 30); g.lineTo(498, 30); g.quadraticCurveTo(470, 178, 256, 178); g.quadraticCurveTo(42, 178, 14, 30); g.closePath();
    inked(g, '#5fe0b4', 14);
    g.beginPath(); g.roundRect(6, 16, 500, 30, 14); inked(g, '#fffaf0', 12);
    g.fillStyle = '#ff8fb0';
    g.beginPath(); g.ellipse(120, 118, 26, 14, 0, 0, Math.PI * 2); g.fill();
    g.beginPath(); g.ellipse(392, 118, 26, 14, 0, 0, Math.PI * 2); g.fill();
    for (const x of [178, 334]) { g.fillStyle = INK; g.beginPath(); g.ellipse(x, 92, 14, 19, 0, 0, Math.PI * 2); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 4, 85, 5, 0, Math.PI * 2); g.fill(); }
    g.beginPath(); g.moveTo(210, 120); g.quadraticCurveTo(256, 166, 302, 120); g.closePath(); inked(g, '#c42248', 9);
  });
  const group = new THREE.Group();
  const mesh = sprite(tex, width * 1.05, width * 0.39);
  mesh.position.set(0, -0.05, 0);
  group.add(mesh);
  return group;
}
