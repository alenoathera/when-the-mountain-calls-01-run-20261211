// Pure turn-based rules engine (zero DOM/browser references).

import {
  ENEMY_TYPES,
  MAP_COLS,
  MAP_ROWS,
  TILES,
  TOTAL_REGIONS,
} from './config.js';
import { createRng } from './rng.js';
import { applyReturnTransformation, generateWorld } from './world.js';

export function createGame(seed) {
  const world = generateWorld(seed);
  const r1 = world.regions[0];
  const startX = 2;
  const startY = r1.entryY;
  r1.outwardPath.push(`${startX},${startY}`);

  const state = {
    world,
    rng: createRng(world.seed ^ 0x517cc1b7),
    regionIndex: 0, // 0..8 -> Regions 1..9
    player: {
      x: startX,
      y: startY,
      hp: 22,
      maxHp: 22,
      warmth: 12,
      maxWarmth: 12,
      oil: 3,
      pitons: 2,
      rations: 3,
      gear: {
        crampons: false,
        lantern: false,
        pitons: false,
      },
    },
    phase: 'OUTWARD', // 'OUTWARD' | 'RETURN'
    status: 'PLAYING', // 'PLAYING' | 'DEAD' | 'VICTORY'
    turns: 0,
    furthestRegion: 1,
    slainCount: 0,
    encounter: null,
    outcome: null,
    logs: [
      `Seed #${world.seed}: ${world.quest.title}.`,
      `Inspect the Trailhead Cairn (?) ahead for the surveyor's clue.`,
      `Arrows/WASD move (1 turn). Collect gear [C][L][P] to master the pass.`,
    ],
  };

  return state;
}

export function currentRegion(state) {
  return state.world.regions[state.regionIndex];
}

function pushLog(state, msg) {
  state.logs.push(msg);
  if (state.logs.length > 30) state.logs.shift();
}

function isWalkableTerrain(tile) {
  return tile !== TILES.WALL && tile !== TILES.CHASM && tile !== TILES.CRAG;
}

function killPlayer(state, cause) {
  state.player.hp = 0;
  state.status = 'DEAD';
  state.encounter = null;
  const reg = currentRegion(state);
  state.outcome = {
    result: 'PERISHED ON THE PASS',
    cause,
    region: reg.number,
    regionName: reg.name,
    furthestRegion: state.furthestRegion,
    phase: state.phase,
    turns: state.turns,
    questTitle: state.world.quest.title,
    questDone: state.world.quest.completed,
    slain: state.slainCount,
  };
  pushLog(state, `FATAL: ${cause} (Region ${reg.number}/9).`);
}

function winRun(state) {
  state.status = 'VICTORY';
  state.encounter = null;
  const reg = currentRegion(state);
  state.outcome = {
    result: 'EXPEDITION RETURNED ALIVE',
    cause: `Completed "${state.world.quest.title}" and descended safely through Timberline Gate.`,
    region: reg.number,
    regionName: reg.name,
    furthestRegion: state.furthestRegion,
    phase: state.phase,
    turns: state.turns,
    questTitle: state.world.quest.title,
    questDone: true,
    slain: state.slainCount,
  };
  pushLog(state, `VICTORY! Escaped the mountain in ${state.turns} turns.`);
}

export function buildEncounterChoices(state) {
  const enc = state.encounter;
  if (!enc) return [];
  const p = state.player;
  const enemy = enc.enemy;
  const reg = currentRegion(state);
  const onIce = reg.grid[p.y][p.x] === TILES.ICE || reg.grid[enemy.y][enemy.x] === TILES.ICE;
  const effectiveAtk = enemy.snared ? Math.max(1, Math.floor(enemy.atk / 2)) : enemy.atk;
  const strikeDmg = 4 + (p.gear.crampons ? 1 : 0);

  // Choice 3 adapts to gear held: Lantern > Pitons > Crampons > Scree fallback.
  let gearOpt;
  if (p.gear.lantern && p.oil > 0) {
    const flareDmg = enemy.typeId === 'wisp' || enemy.typeId === 'harpy' ? 5 : 3;
    gearOpt = {
      slot: 3,
      enabled: true,
      label: 'Lantern Flare',
      cost: '1 Oil',
      effect: `${flareDmg} dmg + STUN 2t (0 hit)`,
      kind: 'LANTERN',
    };
  } else if (p.gear.pitons && p.pitons > 0) {
    gearOpt = {
      slot: 3,
      enabled: true,
      label: 'Piton-Snare',
      cost: '1 Piton',
      effect: `4 dmg + HALVE foe atk (0 hit)`,
      kind: 'PITON',
    };
  } else if (p.gear.crampons) {
    gearOpt = {
      slot: 3,
      enabled: true,
      label: onIce ? 'Ice-Brace Kick' : 'Crampon Shove',
      cost: '0 cost',
      effect: onIce ? `5 dmg + shove (0 hit)` : `3 dmg + shove back (0 hit)`,
      kind: 'CRAMPONS',
    };
  } else {
    gearOpt = {
      slot: 3,
      enabled: true,
      label: 'Hurl Scree',
      cost: '0 cost',
      effect: `2 dmg, take ${Math.max(1, effectiveAtk - 1)} dmg`,
      kind: 'SCREE',
    };
  }

  const proto = ENEMY_TYPES[enemy.typeId];
  let opt4;
  if (proto.appeasable && p.rations > 0) {
    opt4 = {
      slot: 4,
      enabled: true,
      label: 'Toss Ration',
      cost: '1 Ration',
      effect: 'Pacifies hound cleanly (0 hit)',
      kind: 'RATION',
    };
  } else {
    opt4 = {
      slot: 4,
      enabled: p.warmth > 0,
      label: 'Break Away',
      cost: '1 Warmth',
      effect: 'Slip 1 tile back (0 HP hit)',
      kind: 'RETREAT',
    };
  }

  return [
    {
      slot: 1,
      enabled: true,
      label: 'Direct Strike',
      cost: '0 cost',
      effect: `Deal ${strikeDmg} dmg, take ${enemy.stunned > 0 ? 0 : effectiveAtk} dmg`,
      kind: 'STRIKE',
    },
    {
      slot: 2,
      enabled: p.warmth >= 1,
      label: 'Outflank Feint',
      cost: '1 Warmth',
      effect: `Deal 4 dmg, dodge counter-hit`,
      kind: 'FLANK',
    },
    gearOpt,
    opt4,
  ];
}

function openEncounter(state, enemy, reason) {
  state.encounter = {
    enemy,
    reason,
    round: 1,
    lastSummary: reason,
  };
  pushLog(state, `ENCOUNTER: ${enemy.name} (${enemy.hp}/${enemy.maxHp} HP) blocks your step!`);
}

function resolveEnemyCounter(state, enemy, dmgMultiplier = 1, bonusReduce = 0) {
  if (!enemy.alive) return;
  if (enemy.stunned > 0) {
    enemy.stunned--;
    pushLog(state, `${enemy.name} is stunned and cannot strike!`);
    return;
  }
  const base = enemy.snared ? Math.max(1, Math.floor(enemy.atk / 2)) : enemy.atk;
  const dmg = Math.max(1, Math.floor(base * dmgMultiplier) - bonusReduce);
  state.player.hp -= dmg;
  pushLog(state, `${enemy.name} hits you for ${dmg} dmg.`);
  if (state.player.hp <= 0) {
    killPlayer(state, `Slain by ${enemy.name}`);
  }
}

function handleEncounterChoice(state, slot) {
  const choices = buildEncounterChoices(state);
  const chosen = choices.find((c) => c.slot === slot);
  if (!chosen || !chosen.enabled) {
    pushLog(state, `Option [${slot}] is unavailable right now.`);
    return false;
  }

  const enc = state.encounter;
  const enemy = enc.enemy;
  const reg = currentRegion(state);
  const p = state.player;
  state.turns++;

  if (chosen.kind === 'STRIKE') {
    const dmg = 4 + (p.gear.crampons ? 1 : 0);
    enemy.hp -= dmg;
    pushLog(state, `You strike ${enemy.name} for ${dmg} dmg.`);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.slainCount++;
      state.encounter = null;
      pushLog(state, `Defeated ${enemy.name}!`);
      return true;
    }
    resolveEnemyCounter(state, enemy);
  } else if (chosen.kind === 'FLANK') {
    p.warmth = Math.max(0, p.warmth - 1);
    enemy.hp -= 4;
    pushLog(state, `Outflank (-1 Warmth): 4 dmg to ${enemy.name}, dodged its blow.`);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.slainCount++;
      state.encounter = null;
      pushLog(state, `Felled ${enemy.name} cleanly!`);
      return true;
    }
  } else if (chosen.kind === 'LANTERN') {
    p.oil--;
    const dmg = enemy.typeId === 'wisp' || enemy.typeId === 'harpy' ? 5 : 3;
    enemy.hp -= dmg;
    enemy.stunned = Math.max(enemy.stunned, 2);
    pushLog(state, `Lantern Flare (-1 Oil): seared ${enemy.name} for ${dmg} dmg & stunned 2t!`);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.slainCount++;
      state.encounter = null;
      pushLog(state, `${enemy.name} collapses in blinding light!`);
      return true;
    }
  } else if (chosen.kind === 'PITON') {
    p.pitons--;
    enemy.hp -= 4;
    enemy.snared = true;
    enemy.stunned = Math.max(enemy.stunned, 1);
    pushLog(state, `Piton-Snare (-1 Piton): 4 dmg & pinned ${enemy.name} (atk halved)!`);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.slainCount++;
      state.encounter = null;
      pushLog(state, `${enemy.name} is brought down!`);
      return true;
    }
  } else if (chosen.kind === 'CRAMPONS') {
    const onIce = reg.grid[p.y][p.x] === TILES.ICE || reg.grid[enemy.y][enemy.x] === TILES.ICE;
    const dmg = onIce ? 5 : 3;
    enemy.hp -= dmg;
    const dx = Math.sign(enemy.x - p.x);
    const dy = Math.sign(enemy.y - p.y);
    const pushX = enemy.x + dx;
    const pushY = enemy.y + dy;
    if (pushX > 1 && pushX < MAP_COLS - 2 && pushY > 1 && pushY < MAP_ROWS - 2) {
      const destTile = reg.grid[pushY][pushX];
      if (destTile === TILES.CHASM || destTile === TILES.CRAG) {
        enemy.hp -= 5;
        pushLog(state, `Crampon shove knocks ${enemy.name} onto ${destTile} (+5 hazard dmg)!`);
      } else if (isWalkableTerrain(destTile)) {
        enemy.x = pushX;
        enemy.y = pushY;
      }
    }
    pushLog(state, `Crampon brace deals ${dmg} dmg with no counter-hit.`);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.slainCount++;
      state.encounter = null;
      pushLog(state, `${enemy.name} tumbles down the ridge!`);
      return true;
    }
  } else if (chosen.kind === 'SCREE') {
    enemy.hp -= 2;
    pushLog(state, `You hurl loose scree at ${enemy.name} for 2 dmg.`);
    if (enemy.hp <= 0) {
      enemy.alive = false;
      state.slainCount++;
      state.encounter = null;
      pushLog(state, `${enemy.name} drops!`);
      return true;
    }
    resolveEnemyCounter(state, enemy, 1, 1);
  } else if (chosen.kind === 'RATION') {
    p.rations--;
    enemy.alive = false;
    state.encounter = null;
    pushLog(state, `You toss 1 Ration; ${enemy.name} snatches it and melts into the rocks.`);
    return true;
  } else if (chosen.kind === 'RETREAT') {
    p.warmth = Math.max(0, p.warmth - 1);
    const dx = Math.sign(p.x - enemy.x);
    const dy = Math.sign(p.y - enemy.y);
    const stepCandidates = [
      { x: p.x + dx, y: p.y + dy },
      { x: p.x - 1, y: p.y },
      { x: p.x + 1, y: p.y },
      { x: p.x, y: p.y - 1 },
      { x: p.x, y: p.y + 1 },
    ];
    for (const step of stepCandidates) {
      if (step.x <= 1 || step.x >= MAP_COLS - 2 || step.y <= 0 || step.y >= MAP_ROWS - 1) continue;
      if (!isWalkableTerrain(reg.grid[step.y][step.x])) continue;
      if (reg.enemies.some((e) => e.alive && e.x === step.x && e.y === step.y)) continue;
      p.x = step.x;
      p.y = step.y;
      break;
    }
    state.encounter = null;
    pushLog(state, `You break away from ${enemy.name} (-1 Warmth).`);
    return true;
  }

  if (state.status === 'PLAYING' && state.encounter) {
    enc.round++;
  }
  return true;
}

function stepEnemiesAfterTurn(state) {
  const reg = currentRegion(state);
  const p = state.player;
  for (const enemy of reg.enemies) {
    if (!enemy.alive) continue;
    const dist = Math.abs(enemy.x - p.x) + Math.abs(enemy.y - p.y);
    if (dist === 1) {
      openEncounter(state, enemy, `${enemy.name} lunges from adjacent rock!`);
      return;
    }
    if (dist <= 4 && state.rng.chance(0.55)) {
      const dx = Math.sign(p.x - enemy.x);
      const dy = Math.sign(p.y - enemy.y);
      const options = Math.abs(p.x - enemy.x) >= Math.abs(p.y - enemy.y)
        ? [{ x: enemy.x + dx, y: enemy.y }, { x: enemy.x, y: enemy.y + dy }]
        : [{ x: enemy.x, y: enemy.y + dy }, { x: enemy.x + dx, y: enemy.y }];
      for (const next of options) {
        if (next.x <= 2 || next.x >= MAP_COLS - 3 || next.y <= 1 || next.y >= MAP_ROWS - 2) continue;
        const t = reg.grid[next.y][next.x];
        if (!isWalkableTerrain(t) || t === TILES.DROP) continue;
        if (next.x === p.x && next.y === p.y) continue;
        if (reg.enemies.some((o) => o.alive && o !== enemy && o.x === next.x && o.y === next.y)) continue;
        enemy.x = next.x;
        enemy.y = next.y;
        break;
      }
      if (Math.abs(enemy.x - p.x) + Math.abs(enemy.y - p.y) === 1) {
        openEncounter(state, enemy, `${enemy.name} intercepts your trail!`);
        return;
      }
    }
  }
}

function applyColdTick(state) {
  const reg = currentRegion(state);
  const p = state.player;
  if (reg.number >= 4 && state.turns % 6 === 0 && !p.gear.lantern) {
    if (p.warmth > 0) {
      p.warmth--;
      pushLog(state, `High-altitude wind saps warmth (${p.warmth}/${p.maxWarmth}).`);
    } else {
      p.hp--;
      pushLog(state, `Freezing without warmth (-1 HP)!`);
      if (p.hp <= 0) killPlayer(state, 'Hypothermia on the high pass');
    }
  } else if (p.warmth === 0 && state.turns % 3 === 0) {
    p.hp--;
    pushLog(state, `Frostbite eats at unguarded limbs (-1 HP).`);
    if (p.hp <= 0) killPlayer(state, 'Froze in the mountain pass');
  }
}

function handleTilePickupAndEvents(state) {
  const reg = currentRegion(state);
  const p = state.player;
  const tile = reg.grid[p.y][p.x];

  if (tile === TILES.CAIRN) {
    state.world.clueVerified = true;
    pushLog(state, `TRUE CLUE: ${state.world.clueText}`);
  } else if (tile === TILES.GEAR_CRAMPONS) {
    p.gear.crampons = true;
    reg.grid[p.y][p.x] = TILES.TRAIL;
    pushLog(state, `FOUND GEAR: Steel Crampons [C]! Glazed Ice (=) is now safe.`);
  } else if (tile === TILES.GEAR_LANTERN) {
    p.gear.lantern = true;
    p.oil += 2;
    reg.grid[p.y][p.x] = TILES.TRAIL;
    pushLog(state, `FOUND GEAR: Storm-Lantern [L] (+2 Oil)! Shadow Mist (%) pierced.`);
  } else if (tile === TILES.GEAR_PITONS) {
    p.gear.pitons = true;
    p.pitons += 2;
    reg.grid[p.y][p.x] = TILES.TRAIL;
    pushLog(state, `FOUND GEAR: Pitons & Rope [P] (+2 Pitons)! Sheer Drops (H) unlock.`);
  } else if (tile === TILES.CACHE) {
    p.rations += 1;
    p.oil += 1;
    p.hp = Math.min(p.maxHp, p.hp + 3);
    reg.grid[p.y][p.x] = TILES.TRAIL;
    pushLog(state, `Supply cache ($): +1 Ration, +1 Oil, +3 HP.`);
  } else if (tile === TILES.BRAZIER) {
    const key = `${p.x},${p.y}`;
    if (!reg.litBraziers.has(key)) {
      reg.litBraziers.add(key);
      p.warmth = Math.min(p.maxWarmth, p.warmth + 5);
      p.hp = Math.min(p.maxHp, p.hp + 4);
      pushLog(state, `Lit shelter brazier (*): +5 Warmth, +4 HP.`);
    }
  } else if (
    tile === TILES.QUEST_RELIC ||
    tile === TILES.QUEST_CURSE ||
    tile === TILES.QUEST_BEAST
  ) {
    reg.grid[p.y][p.x] = TILES.TRAIL;
    state.world.quest.completed = true;
    state.phase = 'RETURN';
    applyReturnTransformation(state.world);
    pushLog(state, `QUEST COMPLETE: ${state.world.quest.title}!`);
    pushLog(state, `PASS CHANGED: ${state.world.quest.returnReason} Descend to R1 <!`);
  }
}

export function stepTurn(state, action) {
  if (state.status !== 'PLAYING') return false;

  if (action.type === 'CHOICE') {
    if (!state.encounter) return false;
    return handleEncounterChoice(state, action.slot);
  }

  if (state.encounter) {
    // Remind player that an encounter demands a tactical choice [1..4].
    pushLog(state, `Encounter active! Choose [1]–[4] to resolve.`);
    return false;
  }

  const reg = currentRegion(state);
  const p = state.player;

  if (action.type === 'WAIT') {
    state.turns++;
    if (p.rations > 0 && p.hp < p.maxHp) {
      p.rations--;
      p.hp = Math.min(p.maxHp, p.hp + 4);
      p.warmth = Math.min(p.maxWarmth, p.warmth + 2);
      pushLog(state, `Rest & eat 1 Ration: +4 HP, +2 Warmth.`);
    } else {
      pushLog(state, `You catch your breath and watch the ridge.`);
    }
    applyColdTick(state);
    if (state.status === 'PLAYING') stepEnemiesAfterTurn(state);
    return true;
  }

  if (action.type !== 'MOVE') return false;

  const nx = p.x + action.dx;
  const ny = p.y + action.dy;
  if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) return false;

  const targetTile = reg.grid[ny][nx];

  // Check enemy at target tile.
  const targetEnemy = reg.enemies.find((e) => e.alive && e.x === nx && e.y === ny);
  if (targetEnemy) {
    openEncounter(state, targetEnemy, `You confront ${targetEnemy.name} on the trail.`);
    return true;
  }

  // Gate transitions.
  if (targetTile === TILES.GATE_EAST && state.regionIndex < TOTAL_REGIONS - 1) {
    state.turns++;
    state.regionIndex++;
    const nextReg = currentRegion(state);
    nextReg.visited = true;
    p.x = 2;
    p.y = nextReg.entryY;
    state.furthestRegion = Math.max(state.furthestRegion, nextReg.number);
    if (state.phase === 'OUTWARD') nextReg.outwardPath.push(`${p.x},${p.y}`);
    pushLog(state, `Entered Region ${nextReg.number}/9: ${nextReg.name}.`);
    applyColdTick(state);
    return true;
  }

  if (targetTile === TILES.GATE_WEST) {
    if (state.regionIndex === 0) {
      if (state.phase === 'RETURN' && state.world.quest.completed) {
        state.turns++;
        winRun(state);
        return true;
      }
      pushLog(state, `Timberline Gate (<): complete your quest before returning!`);
      return false;
    }
    state.turns++;
    state.regionIndex--;
    const prevReg = currentRegion(state);
    prevReg.visited = true;
    p.x = MAP_COLS - 3;
    p.y = prevReg.exitY;
    pushLog(
      state,
      `${state.phase === 'RETURN' ? 'Descended to' : 'Backtracked to'} Region ${prevReg.number}/9: ${prevReg.name}.`,
    );
    applyColdTick(state);
    return true;
  }

  // Gear-gated sheer drop (H).
  if (targetTile === TILES.DROP) {
    if (!p.gear.pitons || p.pitons <= 0) {
      pushLog(state, `GATED (H): Sheer drop requires Pitons & Rope [P]!`);
      return false;
    }
    p.pitons--;
    reg.grid[ny][nx] = TILES.RIGGED;
    reg.riggedDrops.add(`${nx},${ny}`);
    pushLog(state, `Rigged Piton anchor (+) across sheer drop (-1 Piton).`);
  }

  if (!isWalkableTerrain(targetTile)) {
    pushLog(
      state,
      targetTile === TILES.CHASM
        ? `Impassable chasm (~) blocks that step.`
        : targetTile === TILES.CRAG
          ? `Jagged rockfall (^) blocks that step.`
          : `Cliff wall (#).`,
    );
    return false;
  }

  // Commit move.
  state.turns++;
  p.x = nx;
  p.y = ny;
  if (state.phase === 'OUTWARD') {
    reg.outwardPath.push(`${p.x},${p.y}`);
  }

  // Gear-gated terrain hazards on step.
  if (targetTile === TILES.ICE) {
    if (p.gear.crampons) {
      pushLog(state, `Crampons bite the glazed ice (=) cleanly.`);
    } else {
      p.hp -= 3;
      p.warmth = Math.max(0, p.warmth - 1);
      pushLog(state, `NO CRAMPONS! Slipped on glazed ice (=): -3 HP, -1 Warmth.`);
      if (p.hp <= 0) {
        killPlayer(state, 'Fell on glazed ice without Crampons');
        return true;
      }
    }
  } else if (targetTile === TILES.MIST) {
    if (p.gear.lantern && p.oil > 0) {
      pushLog(state, `Storm-Lantern pierces the shadow mist (%).`);
    } else {
      p.warmth = Math.max(0, p.warmth - 2);
      p.hp -= 2;
      pushLog(state, `NO LANTERN! Shadow mist (%) chills your blood: -2 HP, -2 Warmth.`);
      if (p.hp <= 0) {
        killPlayer(state, 'Swallowed by shadow mist without a Storm-Lantern');
        return true;
      }
    }
  }

  handleTilePickupAndEvents(state);
  if (state.status !== 'PLAYING') return true;

  applyColdTick(state);
  if (state.status !== 'PLAYING') return true;

  stepEnemiesAfterTurn(state);
  return true;
}
