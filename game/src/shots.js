// Deterministic screenshot staging (?shot=<name>&seed=<N>):
// Plays the real rules engine forward from a fresh seeded world (never hand-posed),
// renders twice, and sets window.__shotReady = true.

import { MAP_COLS, MAP_ROWS, TILES } from './config.js';
import { createGame, currentRegion, stepTurn } from './rules.js';
import { renderGame } from './render.js';

function bfsNextStep(reg, startX, startY, isGoalFn, state, reckless = false) {
  const seen = new Set([`${startX},${startY}`]);
  const queue = [{ x: startX, y: startY, firstStep: null }];
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  const p = state.player;

  while (queue.length > 0) {
    const cur = queue.shift();
    if (cur.firstStep && isGoalFn(cur.x, cur.y, reg.grid[cur.y][cur.x])) {
      return cur.firstStep;
    }
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      const t = reg.grid[ny][nx];
      if (t === TILES.WALL || t === TILES.CHASM || t === TILES.CRAG) continue;
      if (t === TILES.DROP && (!p.gear.pitons || p.pitons <= 0)) continue;
      if (!reckless) {
        if (t === TILES.ICE && !p.gear.crampons) continue;
        if (t === TILES.MIST && (!p.gear.lantern || p.oil <= 0)) continue;
      }
      seen.add(key);
      queue.push({
        x: nx,
        y: ny,
        firstStep: cur.firstStep ?? { dx, dy },
      });
    }
  }
  return null;
}

function resolveEncounterSmart(state, aggressive = false) {
  const p = state.player;
  const enc = state.encounter;
  if (!enc) return;
  if (aggressive) {
    stepTurn(state, { type: 'CHOICE', slot: 1 });
    return;
  }
  if (enc.enemy.typeId === 'hound' && p.rations > 1) {
    stepTurn(state, { type: 'CHOICE', slot: 4 });
  } else if (p.gear.lantern && p.oil > 0 && enc.enemy.stunned === 0) {
    stepTurn(state, { type: 'CHOICE', slot: 3 });
  } else if (enc.enemy.stunned > 0) {
    stepTurn(state, { type: 'CHOICE', slot: 1 });
  } else if (p.gear.pitons && p.pitons > 1 && !enc.enemy.snared) {
    stepTurn(state, { type: 'CHOICE', slot: 3 });
  } else if (p.warmth >= 2) {
    stepTurn(state, { type: 'CHOICE', slot: 2 });
  } else if (p.gear.crampons) {
    stepTurn(state, { type: 'CHOICE', slot: 3 });
  } else {
    stepTurn(state, { type: 'CHOICE', slot: 1 });
  }
}

function steerToGoal(state, goalFn, maxSteps = 220, opts = {}) {
  for (let i = 0; i < maxSteps && state.status === 'PLAYING'; i++) {
    if (opts.stopOnEncounter && state.encounter) return;
    if (state.encounter) {
      resolveEncounterSmart(state, Boolean(opts.reckless));
      continue;
    }
    if (!opts.reckless && state.player.hp <= 13 && state.player.rations > 0) {
      stepTurn(state, { type: 'WAIT' });
      continue;
    }
    const reg = currentRegion(state);
    let step = bfsNextStep(reg, state.player.x, state.player.y, goalFn, state, Boolean(opts.reckless));
    if (!step) {
      step = bfsNextStep(reg, state.player.x, state.player.y, goalFn, state, true);
    }
    if (!step) break;
    stepTurn(state, { type: 'MOVE', dx: step.dx, dy: step.dy });
  }
}

function advanceToRegion(state, targetRegionNumber, opts = {}) {
  let guard = 0;
  while (state.status === 'PLAYING' && currentRegion(state).number < targetRegionNumber && guard < 500) {
    guard++;
    if (opts.stopOnEncounterInRegion && currentRegion(state).number >= opts.stopOnEncounterInRegion && state.encounter) {
      return;
    }
    if (state.encounter) {
      resolveEncounterSmart(state, Boolean(opts.reckless));
      continue;
    }
    if (!opts.reckless && state.player.hp <= 13 && state.player.rations > 0) {
      stepTurn(state, { type: 'WAIT' });
      continue;
    }
    const reg = currentRegion(state);
    const needHeal = state.player.hp <= 16 || state.player.warmth <= 6;
    const hasUnlitBrazier = reg.grid.some((row, yy) =>
      row.some((t, xx) => t === TILES.BRAZIER && !reg.litBraziers.has(`${xx},${yy}`)),
    );
    const hasGear = !opts.skipGear && reg.grid.some(
      (row) => row.includes(TILES.GEAR_CRAMPONS) || row.includes(TILES.GEAR_LANTERN) || row.includes(TILES.GEAR_PITONS),
    );
    const hasCache = reg.grid.some((row) => row.includes(TILES.CACHE));

    let step = bfsNextStep(
      reg,
      state.player.x,
      state.player.y,
      (x, y, t) => {
        if (hasGear && (t === TILES.GEAR_CRAMPONS || t === TILES.GEAR_LANTERN || t === TILES.GEAR_PITONS)) {
          return true;
        }
        if (needHeal && hasUnlitBrazier && t === TILES.BRAZIER && !reg.litBraziers.has(`${x},${y}`)) {
          return true;
        }
        if ((needHeal || state.player.rations <= 2) && hasCache && t === TILES.CACHE) {
          return true;
        }
        return t === TILES.GATE_EAST;
      },
      state,
      Boolean(opts.reckless),
    );
    if (!step) {
      step = bfsNextStep(reg, state.player.x, state.player.y, (_x, _y, t) => t === TILES.GATE_EAST, state, true);
    }
    if (!step) break;
    stepTurn(state, { type: 'MOVE', dx: step.dx, dy: step.dy });
  }
}

export function stageShot(shotName, seed) {
  const state = createGame(seed);

  if (shotName === 'start') {
    steerToGoal(state, (_x, _y, t) => t === TILES.CAIRN, 20);
    return state;
  }

  if (shotName === 'cover') {
    steerToGoal(state, (_x, _y, t) => t === TILES.CAIRN, 20);
    advanceToRegion(state, 4, { stopOnEncounterInRegion: 3 });
    if (!state.encounter && state.status === 'PLAYING') {
      const reg = currentRegion(state);
      steerToGoal(
        state,
        (x, y) => reg.enemies.some((e) => e.alive && Math.abs(e.x - x) + Math.abs(e.y - y) <= 1),
        80,
        { stopOnEncounter: true },
      );
    }
    return state;
  }

  if (shotName === 'return') {
    steerToGoal(state, (_x, _y, t) => t === TILES.CAIRN, 20);
    const questReg = state.world.quest.targetRegion;
    advanceToRegion(state, questReg);
    steerToGoal(
      state,
      (_x, _y, t) => t === TILES.QUEST_RELIC || t === TILES.QUEST_CURSE || t === TILES.QUEST_BEAST,
      160,
    );
    const targetReturnReg = Math.max(2, questReg - 2);
    let guard = 0;
    while (state.status === 'PLAYING' && currentRegion(state).number > targetReturnReg && guard < 350) {
      guard++;
      if (state.encounter) {
        resolveEncounterSmart(state, false);
        continue;
      }
      if (state.player.hp <= 12 && state.player.rations > 0) {
        stepTurn(state, { type: 'WAIT' });
        continue;
      }
      const reg = currentRegion(state);
      let step = bfsNextStep(reg, state.player.x, state.player.y, (_x, _y, t) => t === TILES.GATE_WEST, state, false);
      if (!step) {
        step = bfsNextStep(reg, state.player.x, state.player.y, (_x, _y, t) => t === TILES.GATE_WEST, state, true);
      }
      if (!step) break;
      stepTurn(state, { type: 'MOVE', dx: step.dx, dy: step.dy });
    }
    // Now descend to targetReturnReg, resolve any active encounter cleanly, and stand beside changed terrain.
    for (let k = 0; k < 12 && state.status === 'PLAYING'; k++) {
      if (state.encounter) {
        resolveEncounterSmart(state, false);
        continue;
      }
      const reg = currentRegion(state);
      if (reg.changedTiles.size > 0 && k >= 4) break;
      const step = bfsNextStep(
        reg,
        state.player.x,
        state.player.y,
        (x, y) => reg.changedTiles.has(`${x},${y}`) || Math.abs(x - 18) <= 2,
        state,
        false,
      );
      if (!step) break;
      stepTurn(state, { type: 'MOVE', dx: step.dx, dy: step.dy });
    }
    if (state.encounter && state.status === 'PLAYING') {
      stepTurn(state, { type: 'CHOICE', slot: 4 });
    }
    return state;
  }

  if (shotName === 'end') {
    steerToGoal(state, (_x, _y, t) => t === TILES.CAIRN, 20, { reckless: true });
    let guard = 0;
    while (state.status === 'PLAYING' && guard < 800) {
      guard++;
      if (state.encounter) {
        resolveEncounterSmart(state, true);
        continue;
      }
      const reg = currentRegion(state);
      const hasAliveEnemy = reg.enemies.some((e) => e.alive);
      let step = bfsNextStep(
        reg,
        state.player.x,
        state.player.y,
        (x, y, t) => {
          if (hasAliveEnemy && reg.enemies.some((e) => e.alive && e.x === x && e.y === y)) return true;
          if (!state.player.gear.crampons && t === TILES.ICE) return true;
          if (t === TILES.MIST) return true;
          return reg.number < 9 && t === TILES.GATE_EAST;
        },
        state,
        true,
      );
      if (!step) {
        stepTurn(state, { type: 'WAIT' });
      } else {
        stepTurn(state, { type: 'MOVE', dx: step.dx, dy: step.dy });
      }
    }
    return state;
  }

  return state;
}

export function runShotMode(ctx, shotName, seed) {
  const state = stageShot(shotName, seed);
  renderGame(ctx, state, 0.25);
  requestAnimationFrame(() => {
    renderGame(ctx, state, 0.25);
    requestAnimationFrame(() => {
      renderGame(ctx, state, 0.25);
      window.__shotReady = true;
    });
  });
}
