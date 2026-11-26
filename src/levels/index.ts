import firstLight from './01-first-light.json';
import orbitGarden from './02-orbit-garden.json';
import afterglow from './03-afterglow.json';
import prismRails from './04-prism-rails.json';
import steelHalo from './05-steel-halo.json';
import luminousCascade from './06-luminous-cascade.json';
import turningTides from './07-turning-tides.json';
import driftingLanterns from './08-drifting-lanterns.json';
import clockworkBloom from './09-clockwork-bloom.json';
import neonWeave from './10-neon-weave.json';
import stellarEngine from './11-stellar-engine.json';
import finalRadiance from './12-final-radiance.json';
import { FIELD, PHYSICS, RULES } from '../config';
import { Rng } from '../rng';

export type Color = 'blue' | 'orange' | 'purple' | 'green' | 'steel';
export type Power = 'multiball' | 'big-ball' | 'guide' | 'shockwave' | 'fireball' | 'magnet' | 'gumball' | 'wide-catcher';
export interface Peg {
  id: number;
  x: number; y: number;
  x2?: number; y2?: number;
  radius: number;
  color: Color;
  orangeCandidate: boolean;
  lit: boolean;
  removed: boolean;
  /** Kinematic velocity, supplied with position by the caller each fixed step. */
  vx?: number; vy?: number;
  motion?:
    | { type: 'orbit'; x: number; y: number; radius: number; angle: number; angularSpeed: number }
    | { type: 'slide'; x: number; y: number; amplitude: number; period: number; phase: number };
}
export interface Level {
  id: number; name: string; act: number; power: Power; pegs: Peg[];
  orangeCount?: number; guide?: number;
}
interface LevelData {
  id: number; name: string; act: number; power: string;
  orangeSpots: number[];
  orangeCount?: number; guide?: number;
  rows?: { y: number; xs: number[]; slide?: { amplitude: number; period: number; phase?: number } }[];
  rings?: { x: number; y: number; radius: number; count: number; offset: number; angularSpeed?: number }[];
  bricks?: number[][];
  steel?: number[][];
}
const data: LevelData[] = [firstLight, orbitGarden, afterglow, prismRails, steelHalo, luminousCascade,
  turningTides, driftingLanterns, clockworkBloom, neonWeave, stellarEngine, finalRadiance];
export const LEVEL_COUNT = data.length;

/** Absolute simulation time, not frame deltas: deterministic in play and forecasts.
 * Call once before physics each fixed step, including while aiming/clearing.
 * Sliding rows translate rigidly; rings rotate circles (no spinning capsules).
 */
export function updateLevelMotion(level: Level, time: number): void {
  for (const peg of level.pegs) {
    const motion = peg.motion;
    if (!motion) continue;
    if (motion.type === 'orbit') {
      const angle = motion.angle + time * motion.angularSpeed;
      const dx = Math.cos(angle) * motion.radius, dy = Math.sin(angle) * motion.radius;
      peg.x = motion.x + dx;
      peg.y = motion.y + dy;
      peg.vx = -dy * motion.angularSpeed;
      peg.vy = dx * motion.angularSpeed;
    } else {
      const frequency = 2 * Math.PI / motion.period;
      const angle = time * frequency + motion.phase;
      const offset = motion.amplitude * Math.sin(angle);
      peg.x = motion.x + offset;
      peg.y = motion.y;
      peg.vx = motion.amplitude * frequency * Math.cos(angle);
      peg.vy = 0;
    }
  }
}

/** Closest point on a capsule's centre segment (also handles circles). */
export function closestPoint(p: Pick<Peg, 'x' | 'y' | 'x2' | 'y2'>, x: number, y: number) {
  const dx = (p.x2 ?? p.x) - p.x, dy = (p.y2 ?? p.y) - p.y;
  const length2 = dx * dx + dy * dy;
  const t = length2 ? Math.max(0, Math.min(1, ((x - p.x) * dx + (y - p.y) * dy) / length2)) : 0;
  return { x: p.x + dx * t, y: p.y + dy * t };
}

export function validateLevel(level: Level): string[] {
  const errors: string[] = [];
  const ids = new Set<number>();
  for (const p of level.pegs) {
    if (ids.has(p.id)) errors.push(`duplicate id ${p.id}`);
    ids.add(p.id);
    for (const [x, y] of [[p.x, p.y], [p.x2 ?? p.x, p.y2 ?? p.y]]) {
      if (![x, y, p.radius].every(Number.isFinite) || p.radius <= 0 ||
          x! - p.radius < 0 || x! + p.radius > FIELD.width ||
          y! - p.radius < 1.3 || y! + p.radius > PHYSICS.catcherY - 0.5) errors.push(`outside field: ${p.id}`);
    }
  }
  // Segment-to-segment distance is attained at an endpoint unless the segments cross.
  for (let i = 0; i < level.pegs.length; i++) {
    const a = level.pegs[i]!;
    for (const b of level.pegs.slice(i + 1)) {
      const distance = (p: Peg, q: Peg) => Math.min(...[[p.x, p.y], [p.x2 ?? p.x, p.y2 ?? p.y]].map(([x, y]) => {
        const c = closestPoint(q, x!, y!);
        return Math.hypot(x! - c.x, y! - c.y);
      }));
      const orient = (p: Peg, x: number, y: number) => ((p.x2 ?? p.x) - p.x) * (y - p.y) - ((p.y2 ?? p.y) - p.y) * (x - p.x);
      const crosses = orient(a, b.x, b.y) * orient(a, b.x2 ?? b.x, b.y2 ?? b.y) < 0 &&
        orient(b, a.x, a.y) * orient(b, a.x2 ?? a.x, a.y2 ?? a.y) < 0;
      if (crosses || Math.min(distance(a, b), distance(b, a)) < a.radius + b.radius + 0.02) errors.push(`overlap: ${a.id}/${b.id}`);
    }
  }
  const orangeCount = level.orangeCount ?? RULES.orangeCount;
  if (level.pegs.filter(p => p.orangeCandidate).length < orangeCount + 3) errors.push('not enough orange spots');
  if (level.pegs.filter(p => p.color === 'orange').length !== orangeCount) errors.push(`expected ${orangeCount} oranges`);
  if (level.pegs.filter(p => p.color === 'green').length !== 2) errors.push('expected 2 greens');
  if (level.pegs.filter(p => p.color === 'purple').length !== 1) errors.push('expected 1 purple');
  return errors;
}

export function loadLevel(index: number, rng: Rng): Level {
  const source = data[index];
  if (!source) throw new Error(`Unknown level index ${index}`);
  const pegs: Peg[] = [];
  const add = (x: number, y: number, extra: Partial<Peg> = {}) => pegs.push({
    id: pegs.length, x, y, radius: PHYSICS.pegRadius, color: 'blue',
    orangeCandidate: true, lit: false, removed: false, ...extra,
  });
  for (const row of source.rows ?? []) for (const x of row.xs) add(x, row.y, row.slide ? {
    motion: { type: 'slide', x, y: row.y, ...row.slide, phase: row.slide.phase ?? 0 },
  } : {});
  for (const ring of source.rings ?? []) for (let i = 0; i < ring.count; i++) {
    const angle = i * Math.PI * 2 / ring.count + ring.offset;
    add(ring.x + Math.cos(angle) * ring.radius, ring.y + Math.sin(angle) * ring.radius, ring.angularSpeed ? {
      motion: { type: 'orbit', x: ring.x, y: ring.y, radius: ring.radius, angle, angularSpeed: ring.angularSpeed },
    } : {});
  }
  for (const [x, y, x2, y2] of source.bricks ?? []) add(x!, y!, { x2, y2, radius: 0.14 });
  for (const [x, y, radius] of source.steel ?? []) add(x!, y!, { radius, color: 'steel', orangeCandidate: false });
  for (const p of pegs) p.orangeCandidate = p.color !== 'steel' && source.orangeSpots.includes(p.id);
  if (source.orangeSpots.some(id => !pegs[id] || pegs[id]!.color === 'steel')) throw new Error(`${source.name}: invalid orange spot`);
  const candidates = pegs.filter(p => p.orangeCandidate);
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j]!, candidates[i]!];
  }
  const orangeCount = source.orangeCount ?? RULES.orangeCount;
  candidates.slice(0, orangeCount).forEach(p => { p.color = 'orange'; });
  candidates.slice(orangeCount, orangeCount + 2).forEach(p => { p.color = 'green'; });
  candidates[orangeCount + 2]!.color = 'purple';
  const level = { ...source, power: source.power as Power, pegs };
  updateLevelMotion(level, 0);
  const errors = validateLevel(level);
  if (errors.length) throw new Error(`${source.name}: ${errors.join(', ')}`);
  return level;
}
