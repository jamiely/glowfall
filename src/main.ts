import './style.css';
import { Game } from './app';

const params = new URLSearchParams(location.search);
const requestedSeed = Number(params.get('seed'));
const seed = params.has('seed') && Number.isFinite(requestedSeed) ? requestedSeed : Date.now() >>> 0;
const game = new Game(document.querySelector<HTMLElement>('#app')!, seed, params.get('debug') === '1');

// Explicit instrumentation only; later attract/high-score/credit adapters can wrap GameCore.
declare global { interface Window { glowfall?: Game } }
if (params.has('test') || params.get('debug') === '1') window.glowfall = game;
