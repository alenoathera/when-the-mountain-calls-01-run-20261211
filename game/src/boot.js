// Entry boot module: parses ?seed and ?shot params, runs fixed-step 1/60s loop or shot staging.

import { DEFAULT_SEED, FIXED_DT } from './config.js';
import { bindInput } from './input.js';
import { renderGame } from './render.js';
import { normalizeSeed } from './rng.js';
import { createGame, stepTurn } from './rules.js';
import { runShotMode } from './shots.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const params = new URLSearchParams(window.location.search);
const initialSeed = normalizeSeed(params.get('seed') ?? DEFAULT_SEED);
const shotName = params.get('shot');

if (shotName) {
  runShotMode(ctx, shotName, initialSeed);
} else {
  let currentSeed = initialSeed;
  let state = createGame(currentSeed);
  let elapsed = 0;
  let accumulator = 0;
  let lastTime = performance.now();

  bindInput(canvas, {
    onAction(action) {
      stepTurn(state, action);
    },
    onRestartSameSeed() {
      state = createGame(currentSeed);
    },
    onNextSeed() {
      currentSeed = normalizeSeed(currentSeed + 137);
      state = createGame(currentSeed);
    },
  });

  function tick(now) {
    const dt = Math.min(0.1, (now - lastTime) / 1000);
    lastTime = now;
    accumulator += dt;
    while (accumulator >= FIXED_DT) {
      elapsed += FIXED_DT;
      accumulator -= FIXED_DT;
    }
    renderGame(ctx, state, elapsed);
    requestAnimationFrame(tick);
  }

  renderGame(ctx, state, 0);
  requestAnimationFrame(tick);
}
