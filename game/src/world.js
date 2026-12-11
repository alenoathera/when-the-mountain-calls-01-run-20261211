// Seeded 9-region mountain pass generator, connectivity verifier, true clue builder, and return-pass mutations.

import {
  ENEMY_TYPES,
  MAP_COLS,
  MAP_ROWS,
  QUEST_TYPES,
  REGION_NAMES,
  TILES,
  TOTAL_REGIONS,
} from './config.js';
import { createRng, normalizeSeed } from './rng.js';

function makeGrid(fill = TILES.WALL) {
  const rows = [];
  for (let y = 0; y < MAP_ROWS; y++) {
    rows.push(new Array(MAP_COLS).fill(fill));
  }
  return rows;
}

function inBounds(x, y) {
  return x >= 1 && x < MAP_COLS - 1 && y >= 1 && y < MAP_ROWS - 1;
}

function carveBrush(grid, cx, cy, radius = 1, tile = TILES.TRAIL) {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > radius + 1) continue;
      const nx = cx + dx;
      const ny = cy + dy;
      if (inBounds(nx, ny)) grid[ny][nx] = tile;
    }
  }
}

function carveCorridor(grid, x0, y0, x1, y1, rng, width = 1) {
  let x = x0;
  let y = y0;
  const path = [{ x, y }];
  carveBrush(grid, x, y, width);
  while (x !== x1 || y !== y1) {
    const dx = x1 - x;
    const dy = y1 - y;
    const stepX = dx === 0 ? 0 : Math.sign(dx);
    const stepY = dy === 0 ? 0 : Math.sign(dy);
    if (stepX !== 0 && stepY !== 0) {
      if (rng.chance(0.62)) x += stepX;
      else y += stepY;
    } else if (stepX !== 0) {
      x += stepX;
      if (rng.chance(0.24) && y > 3 && y < MAP_ROWS - 4) {
        y += rng.pick([-1, 1]);
      }
    } else {
      y += stepY;
    }
    x = Math.max(1, Math.min(MAP_COLS - 2, x));
    y = Math.max(2, Math.min(MAP_ROWS - 3, y));
    carveBrush(grid, x, y, width);
    path.push({ x, y });
  }
  return path;
}

function isPassableWithoutGear(tile) {
  return (
    tile !== TILES.WALL &&
    tile !== TILES.CHASM &&
    tile !== TILES.CRAG &&
    tile !== TILES.DROP
  );
}

function bfsReachable(grid, startX, startY, allowTileFn) {
  const seen = new Set();
  const queue = [{ x: startX, y: startY }];
  seen.add(`${startX},${startY}`);
  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  while (queue.length > 0) {
    const cur = queue.shift();
    for (const [dx, dy] of dirs) {
      const nx = cur.x + dx;
      const ny = cur.y + dy;
      if (nx < 0 || nx >= MAP_COLS || ny < 0 || ny >= MAP_ROWS) continue;
      const key = `${nx},${ny}`;
      if (seen.has(key)) continue;
      if (!allowTileFn(grid[ny][nx])) continue;
      seen.add(key);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen;
}

function pickEnemyPoolForRegion(regionNum, rng) {
  if (regionNum <= 2) return rng.pick(['stalker', 'hound']);
  if (regionNum <= 4) return rng.pick(['stalker', 'hound', 'harpy']);
  if (regionNum <= 6) return rng.pick(['hound', 'borer', 'harpy', 'stalker']);
  return rng.pick(['borer', 'harpy', 'sentinel']);
}

function spawnEnemy(typeId, x, y, idSuffix) {
  const proto = ENEMY_TYPES[typeId];
  return {
    id: `${typeId}-${idSuffix}`,
    typeId,
    glyph: proto.glyph,
    name: proto.name,
    x,
    y,
    hp: proto.maxHp,
    maxHp: proto.maxHp,
    atk: proto.atk,
    stunned: 0,
    snared: false,
    alive: true,
    isReturnSpawn: false,
  };
}

function generateRegion(regionNum, entryY, exitY, rng, config) {
  const grid = makeGrid(TILES.WALL);
  const midX = rng.int(12, 23);
  const midY = rng.int(4, MAP_ROWS - 5);

  const legA = carveCorridor(grid, 2, entryY, midX, midY, rng, 1);
  const legB = carveCorridor(grid, midX, midY, MAP_COLS - 3, exitY, rng, 1);
  const mainTrail = [...legA, ...legB];

  // Carve north & south alpine alcoves so each region has alternate paths and landmarks.
  const northX = rng.int(8, 26);
  const northY = rng.int(2, 5);
  const southX = rng.int(8, 26);
  const southY = rng.int(MAP_ROWS - 6, MAP_ROWS - 3);
  const northBranch = carveCorridor(grid, midX, midY, northX, northY, rng, 1);
  const southBranch = carveCorridor(grid, midX, midY, southX, southY, rng, 1);

  // Add a shortcut loop in mid-to-high regions gated by Pitons (H) or Ice (=).
  let shortcutPos = null;
  if (regionNum >= 3) {
    const scX = rng.int(16, 28);
    const scY = northY + 1;
    carveCorridor(grid, northX, northY, scX, scY, rng, 0);
    carveCorridor(grid, scX, scY, MAP_COLS - 5, exitY, rng, 0);
    if (grid[scY][scX] === TILES.TRAIL) {
      grid[scY][scX] = regionNum >= 5 ? TILES.DROP : TILES.ICE;
      shortcutPos = { x: scX, y: scY };
    }
  }

  // Place gates.
  grid[entryY][1] = TILES.GATE_WEST;
  grid[entryY][2] = TILES.TRAIL;
  if (regionNum < TOTAL_REGIONS) {
    grid[exitY][MAP_COLS - 2] = TILES.GATE_EAST;
    grid[exitY][MAP_COLS - 3] = TILES.TRAIL;
  }

  // Sprinkle non-blocking crags and hazards off the critical backbone, plus gear-gated hazards.
  const safeSpine = new Set(mainTrail.map((p) => `${p.x},${p.y}`));
  const hazardCandidates = [...northBranch, ...southBranch].filter(
    (p) =>
      p.x >= 5 &&
      p.x <= MAP_COLS - 6 &&
      !safeSpine.has(`${p.x},${p.y}`) &&
      grid[p.y][p.x] === TILES.TRAIL,
  );
  for (const pt of rng.shuffle(hazardCandidates).slice(0, 4 + Math.floor(regionNum / 2))) {
    const roll = rng.next();
    if (regionNum >= 2 && roll < 0.36) grid[pt.y][pt.x] = TILES.ICE;
    else if (regionNum >= 3 && roll < 0.68) grid[pt.y][pt.x] = TILES.MIST;
    else if (roll < 0.85) grid[pt.y][pt.x] = TILES.CRAG;
    else grid[pt.y][pt.x] = TILES.CHASM;
  }

  // Add one gated hazard directly along a side stretch on the main trail in mid/high regions
  // while keeping connectivity verified around or via gear.
  if (regionNum >= 3 && legB.length > 6) {
    const p = legB[Math.floor(legB.length * 0.55)];
    if (p.x > 5 && p.x < MAP_COLS - 6) {
      // Widen around it so there is always a costly/icy choice or clear bypass.
      carveBrush(grid, p.x, p.y, 1, TILES.TRAIL);
      grid[p.y][p.x] = regionNum >= 6 ? TILES.MIST : TILES.ICE;
    }
  }

  // Place brazier shelter (*) in most regions.
  const brazierSpot = southBranch[Math.floor(southBranch.length * 0.7)] ?? { x: midX, y: midY };
  if (grid[brazierSpot.y][brazierSpot.x] === TILES.WALL) {
    grid[brazierSpot.y][brazierSpot.x] = TILES.TRAIL;
  }
  if (brazierSpot.x > 3 && brazierSpot.x < MAP_COLS - 4) {
    grid[brazierSpot.y][brazierSpot.x] = TILES.BRAZIER;
  }

  // Place supply cache ($).
  if (regionNum % 2 === 0 || rng.chance(0.55)) {
    const cacheSpot = northBranch[Math.floor(northBranch.length * 0.6)];
    if (cacheSpot && grid[cacheSpot.y][cacheSpot.x] === TILES.TRAIL) {
      grid[cacheSpot.y][cacheSpot.x] = TILES.CACHE;
    }
  }

  // Region 1 gets Trailhead Cairn (?) near start.
  let cairnPos = null;
  if (regionNum === 1) {
    const cx = 5;
    const cy = entryY;
    carveBrush(grid, cx, cy, 1, TILES.TRAIL);
    grid[cy][cx] = TILES.CAIRN;
    cairnPos = { x: cx, y: cy };
  }

  // Place Gear if assigned to this region.
  let gearPos = null;
  if (config.gearTile) {
    const gx = config.gearSide === 'N' ? northX : southX;
    const gy = config.gearSide === 'N' ? northY : southY;
    carveBrush(grid, gx, gy, 1, TILES.TRAIL);
    grid[gy][gx] = config.gearTile;
    gearPos = { x: gx, y: gy, tile: config.gearTile };
  }

  // Place Quest Objective if assigned to this region.
  let questPos = null;
  if (config.questTile) {
    const qx = config.questSide === 'N' ? northX : config.questSide === 'S' ? southX : MAP_COLS - 5;
    const qy = config.questSide === 'N' ? northY : config.questSide === 'S' ? southY : exitY;
    carveBrush(grid, qx, qy, 1, TILES.TRAIL);
    grid[qy][qx] = config.questTile;
    questPos = { x: qx, y: qy, side: config.questSide };
  }

  // Guarantee connectivity from west entry (2, entryY) to east exit (MAP_COLS-3, exitY) and landmarks
  // WITHOUT relying on impassable drops/chasms/crags.
  const reachable = bfsReachable(grid, 2, entryY, isPassableWithoutGear);
  const mustReach = [];
  if (regionNum < TOTAL_REGIONS) mustReach.push({ x: MAP_COLS - 3, y: exitY });
  if (gearPos) mustReach.push({ x: gearPos.x, y: gearPos.y });
  if (questPos) mustReach.push({ x: questPos.x, y: questPos.y });
  if (cairnPos) mustReach.push({ x: cairnPos.x, y: cairnPos.y });

  for (const target of mustReach) {
    if (!reachable.has(`${target.x},${target.y}`)) {
      carveCorridor(grid, 2, entryY, target.x, target.y, rng, 1);
      // Restore target tile if corridor overwrote it.
      if (gearPos && target.x === gearPos.x && target.y === gearPos.y) {
        grid[target.y][target.x] = gearPos.tile;
      }
      if (questPos && target.x === questPos.x && target.y === questPos.y) {
        grid[target.y][target.x] = config.questTile;
      }
      if (cairnPos && target.x === cairnPos.x && target.y === cairnPos.y) {
        grid[target.y][target.x] = TILES.CAIRN;
      }
    }
  }
  // Ensure gates were never overwritten.
  grid[entryY][1] = TILES.GATE_WEST;
  if (regionNum < TOTAL_REGIONS) grid[exitY][MAP_COLS - 2] = TILES.GATE_EAST;

  // Spawn 2-3 ordinary creatures along walkable tiles at safe distance from entry gate.
  const enemies = [];
  const enemyCandidates = [];
  for (let y = 2; y < MAP_ROWS - 2; y++) {
    for (let x = 7; x < MAP_COLS - 5; x++) {
      if (grid[y][x] === TILES.TRAIL && Math.abs(x - 2) + Math.abs(y - entryY) >= 6) {
        enemyCandidates.push({ x, y });
      }
    }
  }
  const desiredCount = regionNum === 1 ? 1 : regionNum <= 4 ? 2 : 3;
  const picked = rng.shuffle(enemyCandidates);
  for (const spot of picked) {
    if (enemies.length >= desiredCount) break;
    if (enemies.some((e) => Math.abs(e.x - spot.x) + Math.abs(e.y - spot.y) < 5)) continue;
    const typeId = pickEnemyPoolForRegion(regionNum, rng);
    enemies.push(spawnEnemy(typeId, spot.x, spot.y, `${regionNum}-${enemies.length + 1}`));
  }

  return {
    number: regionNum,
    name: REGION_NAMES[regionNum - 1],
    grid,
    entryY,
    exitY,
    enemies,
    litBraziers: new Set(),
    riggedDrops: new Set(),
    changedTiles: new Map(), // "x,y" -> "collapsed" | "melted" | "shattered" | "frost"
    outwardPath: [],
    shortcutPos,
    gearPos,
    questPos,
    cairnPos,
    visited: regionNum === 1,
    transformed: false,
  };
}

export function generateWorld(rawSeed) {
  const seed = normalizeSeed(rawSeed);
  const rng = createRng(seed);

  // Pick ONE quest per seed.
  const questKeys = Object.keys(QUEST_TYPES);
  const questType = rng.pick(questKeys);
  const questMeta = QUEST_TYPES[questType];
  const questRegion = rng.int(7, 9);
  const questSide = rng.pick(['N', 'S', 'E']);

  // Place the 3 gating gear items in strictly distinct, progressive reachable regions.
  const cramponRegion = rng.int(1, 2);
  const lanternRegion = rng.int(3, 4);
  const pitonRegion = rng.int(5, 6);

  const gearSides = {
    crampons: rng.pick(['N', 'S']),
    lantern: rng.pick(['N', 'S']),
    pitons: rng.pick(['N', 'S']),
  };

  const regions = [];
  let prevExitY = rng.int(7, 13);

  for (let r = 1; r <= TOTAL_REGIONS; r++) {
    const entryY = prevExitY;
    const exitY = r < TOTAL_REGIONS ? rng.int(5, MAP_ROWS - 6) : entryY;
    prevExitY = exitY;

    let gearTile = null;
    let gearSide = 'N';
    if (r === cramponRegion) {
      gearTile = TILES.GEAR_CRAMPONS;
      gearSide = gearSides.crampons;
    } else if (r === lanternRegion) {
      gearTile = TILES.GEAR_LANTERN;
      gearSide = gearSides.lantern;
    } else if (r === pitonRegion) {
      gearTile = TILES.GEAR_PITONS;
      gearSide = gearSides.pitons;
    }

    const questTile = r === questRegion ? questMeta.glyph : null;
    regions.push(
      generateRegion(r, entryY, exitY, rng, {
        gearTile,
        gearSide,
        questTile,
        questSide,
      }),
    );
  }

  const sideLabel = questSide === 'N' ? 'North ridge' : questSide === 'S' ? 'South hollow' : 'East ledge';
  const clueText =
    `${questMeta.short.split(' ')[0]} awaits in R${questRegion} ${REGION_NAMES[questRegion - 1]} (${sideLabel}). ` +
    `Crampons in R${cramponRegion}, Lantern in R${lanternRegion}, Pitons in R${pitonRegion}.`;

  return {
    seed,
    regions,
    quest: {
      type: questType,
      title: questMeta.title,
      short: questMeta.short,
      targetRegion: questRegion,
      targetSide: sideLabel,
      completed: false,
      returnReason: questMeta.returnReason,
    },
    gearRegions: {
      crampons: cramponRegion,
      lantern: lanternRegion,
      pitons: pitonRegion,
    },
    clueText,
    clueVerified: false,
  };
}

/**
 * Mutate the 9 regions for the RETURN journey as a direct consequence of the outward climb
 * and the seed's quest type (no random re-roll of the whole pass).
 */
export function applyReturnTransformation(world) {
  const rng = createRng(world.seed ^ 0x9e3779b9);
  const qType = world.quest.type;

  for (const region of world.regions) {
    if (region.transformed) continue;
    region.transformed = true;

    const visitedSet = new Set(region.outwardPath);
    const trailSteps = region.outwardPath.filter((key) => {
      const [x, y] = key.split(',').map(Number);
      return x >= 5 && x <= MAP_COLS - 6 && region.grid[y][x] === TILES.TRAIL;
    });

    if (qType === 'RELIC') {
      // Bridges/scree along outward trail collapse into chasms or rubble; cairn sentinels awaken.
      for (let i = 2; i < trailSteps.length; i += 5) {
        const [x, y] = trailSteps[i].split(',').map(Number);
        // Carve a bypass tile beside any collapsed tile so the pass stays traversable.
        if (inBounds(x, y - 1) && region.grid[y - 1][x] === TILES.WALL) {
          region.grid[y - 1][x] = TILES.RUBBLE;
          region.changedTiles.set(`${x},${y - 1}`, 'detour');
        } else if (inBounds(x, y + 1) && region.grid[y + 1][x] === TILES.WALL) {
          region.grid[y + 1][x] = TILES.RUBBLE;
          region.changedTiles.set(`${x},${y + 1}`, 'detour');
        }
        region.grid[y][x] = i % 10 === 2 ? TILES.CHASM : TILES.ICE;
        region.changedTiles.set(`${x},${y}`, 'collapsed');
      }
      if (region.number >= 2 && region.number <= world.quest.targetRegion) {
        const spot = pickReturnEnemySpot(region, visitedSet, rng);
        if (spot) {
          const s = spawnEnemy('sentinel', spot.x, spot.y, `ret-${region.number}`);
          s.isReturnSpawn = true;
          region.enemies.push(s);
        }
      }
    } else if (qType === 'CURSE') {
      // Glazed ice melts into meltwater/rubble; frozen walls open vents; Thaw Wisps appear.
      for (let y = 2; y < MAP_ROWS - 2; y++) {
        for (let x = 3; x < MAP_COLS - 3; x++) {
          if (region.grid[y][x] === TILES.ICE) {
            region.grid[y][x] = TILES.CHASM;
            region.changedTiles.set(`${x},${y}`, 'melted');
            if (inBounds(x, y - 1) && region.grid[y - 1][x] === TILES.WALL) {
              region.grid[y - 1][x] = TILES.RUBBLE;
              region.changedTiles.set(`${x},${y - 1}`, 'melted');
            }
          }
        }
      }
      for (let i = 3; i < trailSteps.length; i += 6) {
        const [x, y] = trailSteps[i].split(',').map(Number);
        region.grid[y][x] = TILES.MIST;
        region.changedTiles.set(`${x},${y}`, 'melted');
      }
      if (region.number >= 2 && region.number <= world.quest.targetRegion) {
        const spot = pickReturnEnemySpot(region, visitedSet, rng);
        if (spot) {
          const w = spawnEnemy('wisp', spot.x, spot.y, `ret-${region.number}`);
          w.isReturnSpawn = true;
          region.enemies.push(w);
        }
      }
    } else {
      // BEAST: fleeing wyrm breaks rock walls into rubble and drops rockfall crags on outward choke points.
      for (let i = 2; i < trailSteps.length; i += 5) {
        const [x, y] = trailSteps[i].split(',').map(Number);
        region.grid[y][x] = TILES.CRAG;
        region.changedTiles.set(`${x},${y}`, 'shattered');
        for (const dy of [-1, 1]) {
          if (inBounds(x, y + dy) && region.grid[y + dy][x] === TILES.WALL) {
            region.grid[y + dy][x] = TILES.RUBBLE;
            region.changedTiles.set(`${x},${y + dy}`, 'shattered');
          }
        }
      }
      if (region.number >= 2 && region.number <= world.quest.targetRegion) {
        const spot = pickReturnEnemySpot(region, visitedSet, rng);
        if (spot) {
          const h = spawnEnemy('hound', spot.x, spot.y, `ret-${region.number}`);
          h.isReturnSpawn = true;
          region.enemies.push(h);
        }
      }
    }

    // Guarantee return path connectivity from east gate back to west gate even after mutations.
    const check = bfsReachable(region.grid, 2, region.entryY, isPassableWithoutGear);
    const eastTarget = `${MAP_COLS - 3},${region.exitY}`;
    if (region.number < TOTAL_REGIONS && !check.has(eastTarget)) {
      const carved = carveCorridor(region.grid, 2, region.entryY, MAP_COLS - 3, region.exitY, rng, 0);
      for (const p of carved) {
        region.changedTiles.set(`${p.x},${p.y}`, 'detour');
      }
      region.grid[region.entryY][1] = TILES.GATE_WEST;
      region.grid[region.exitY][MAP_COLS - 2] = TILES.GATE_EAST;
    }
  }
}

function pickReturnEnemySpot(region, visitedSet, rng) {
  const spots = [];
  for (const key of visitedSet) {
    const [x, y] = key.split(',').map(Number);
    if (x < 6 || x > MAP_COLS - 7) continue;
    const t = region.grid[y][x];
    if (t !== TILES.TRAIL && t !== TILES.RUBBLE) continue;
    if (region.enemies.some((e) => e.alive && e.x === x && e.y === y)) continue;
    spots.push({ x, y });
  }
  return spots.length > 0 ? rng.pick(spots) : null;
}
