// Decoupled ASCII canvas renderer: draws map, status panel, encounter tactics, log, credits, and run outcome.

import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  COLORS,
  CREDITS_LINE,
  LAYOUT,
  MAP_COLS,
  MAP_ROWS,
  TILES,
  TOTAL_REGIONS,
} from './config.js';
import { buildEncounterChoices, currentRegion } from './rules.js';

function drawBox(ctx, x, y, w, h, fill = COLORS.panel, stroke = COLORS.border) {
  ctx.fillStyle = fill;
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
}

function wrapLines(ctx, text, maxWidth) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && line) {
      lines.push(line);
      line = w;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function tileAppearance(tile, region, x, y, phase) {
  const key = `${x},${y}`;
  const isLit = region.litBraziers.has(key);
  const changeKind = region.changedTiles.get(key);
  let bg = null;
  if (phase === 'RETURN' && changeKind) {
    bg = changeKind === 'melted' ? COLORS.meltBg : COLORS.changedBg;
  }

  switch (tile) {
    case TILES.WALL:
      return { ch: '#', fg: '#394c63', bg };
    case TILES.TRAIL:
      return { ch: '.', fg: '#7c91ab', bg };
    case TILES.RUBBLE:
      return { ch: ',', fg: '#e3a568', bg };
    case TILES.ICE:
      return { ch: '=', fg: COLORS.ice, bg: bg ?? 'rgba(126, 230, 255, 0.08)' };
    case TILES.MIST:
      return { ch: '%', fg: COLORS.mist, bg: bg ?? 'rgba(177, 140, 255, 0.10)' };
    case TILES.DROP:
      return { ch: 'H', fg: COLORS.rope, bg: bg ?? 'rgba(243, 174, 78, 0.12)' };
    case TILES.RIGGED:
      return { ch: '+', fg: COLORS.good, bg };
    case TILES.CHASM:
      return { ch: '~', fg: '#4ea8ff', bg: bg ?? 'rgba(56, 152, 255, 0.12)' };
    case TILES.CRAG:
      return { ch: '^', fg: '#e57373', bg: bg ?? 'rgba(229, 115, 115, 0.10)' };
    case TILES.BRAZIER:
      return { ch: '*', fg: isLit ? '#ffd166' : '#c98a3c', bg: isLit ? 'rgba(255, 209, 102, 0.18)' : bg };
    case TILES.CAIRN:
      return { ch: '?', fg: '#64dfdf', bg: 'rgba(100, 223, 223, 0.14)' };
    case TILES.GATE_WEST:
    case TILES.GATE_EAST:
      return { ch: tile, fg: COLORS.accent, bg: 'rgba(255, 224, 102, 0.14)' };
    case TILES.GEAR_CRAMPONS:
    case TILES.GEAR_LANTERN:
    case TILES.GEAR_PITONS:
      return { ch: tile, fg: COLORS.good, bg: 'rgba(94, 227, 155, 0.18)' };
    case TILES.CACHE:
      return { ch: '$', fg: '#ffd166', bg: 'rgba(255, 209, 102, 0.12)' };
    case TILES.QUEST_RELIC:
    case TILES.QUEST_CURSE:
    case TILES.QUEST_BEAST:
      return { ch: tile, fg: COLORS.quest, bg: 'rgba(255, 133, 200, 0.22)' };
    default:
      return { ch: tile, fg: COLORS.text, bg };
  }
}

export function getEncounterChoiceRects() {
  const rects = [];
  const x = LAYOUT.panelX + 12;
  const w = LAYOUT.panelW - 24;
  const startY = LAYOUT.panelY + 344;
  const h = 58;
  const gap = 8;
  for (let i = 0; i < 4; i++) {
    rects.push({ slot: i + 1, x, y: startY + i * (h + gap), w, h });
  }
  return rects;
}

export function renderGame(ctx, state, elapsedSec = 0) {
  const reg = currentRegion(state);
  const p = state.player;
  const mono = '"DejaVu Sans Mono", "Liberation Mono", ui-monospace, Menlo, Consolas, monospace';

  ctx.fillStyle = COLORS.bg;
  ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

  // 1. Header Bar
  drawBox(ctx, 16, 10, CANVAS_WIDTH - 32, 36, COLORS.panelAlt, COLORS.border);
  ctx.font = `bold 16px ${mono}`;
  ctx.textBaseline = 'middle';
  ctx.fillStyle = COLORS.accent;
  ctx.fillText('RIDGEWARD', 28, 28);
  ctx.font = `14px ${mono}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText('— When the Mountain Calls', 124, 28);

  // Phase badge
  const isReturn = state.phase === 'RETURN';
  const phaseLabel = isReturn ? 'PHASE: RETURN — PASS CHANGED!' : 'PHASE: OUTWARD ASCENT';
  const phaseBg = isReturn ? '#4c2614' : '#16304b';
  const phaseBorder = isReturn ? COLORS.warn : '#3a6ea5';
  const phaseText = isReturn ? '#ffd089' : '#9ad0ff';
  const badgeW = isReturn ? 276 : 210;
  const badgeX = 480;
  drawBox(ctx, badgeX, 15, badgeW, 26, phaseBg, phaseBorder);
  ctx.font = `bold 13px ${mono}`;
  ctx.fillStyle = phaseText;
  ctx.fillText(phaseLabel, badgeX + 10, 28);

  ctx.font = `bold 13px ${mono}`;
  ctx.fillStyle = COLORS.text;
  ctx.fillText(`SEED #${state.world.seed}`, 1010, 28);
  ctx.fillStyle = COLORS.muted;
  ctx.fillText(`TURN ${state.turns}`, 1165, 28);

  // 2. ASCII Map Frame
  const mapBoxW = LAYOUT.mapPadX * 2 + MAP_COLS * LAYOUT.cellW;
  const mapBoxH = LAYOUT.mapPadY * 2 + MAP_ROWS * LAYOUT.cellH;
  drawBox(ctx, LAYOUT.mapX, LAYOUT.mapY, mapBoxW, mapBoxH, '#090e14', isReturn ? COLORS.warn : COLORS.border);

  ctx.font = `bold 19px ${mono}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  for (let y = 0; y < MAP_ROWS; y++) {
    for (let x = 0; x < MAP_COLS; x++) {
      const cellX = LAYOUT.mapX + LAYOUT.mapPadX + x * LAYOUT.cellW;
      const cellY = LAYOUT.mapY + LAYOUT.mapPadY + y * LAYOUT.cellH;
      const cx = cellX + LAYOUT.cellW / 2;
      const cy = cellY + LAYOUT.cellH / 2 + 1;

      const tile = reg.grid[y][x];
      const app = tileAppearance(tile, reg, x, y, state.phase);
      if (app.bg) {
        ctx.fillStyle = app.bg;
        ctx.fillRect(cellX + 1, cellY + 1, LAYOUT.cellW - 2, LAYOUT.cellH - 2);
      }
      ctx.fillStyle = app.fg;
      ctx.fillText(app.ch, cx, cy);
    }
  }

  // Draw enemies
  for (const enemy of reg.enemies) {
    if (!enemy.alive) continue;
    const cellX = LAYOUT.mapX + LAYOUT.mapPadX + enemy.x * LAYOUT.cellW;
    const cellY = LAYOUT.mapY + LAYOUT.mapPadY + enemy.y * LAYOUT.cellH;
    const cx = cellX + LAYOUT.cellW / 2;
    const cy = cellY + LAYOUT.cellH / 2 + 1;
    const inCombat = state.encounter && state.encounter.enemy === enemy;
    ctx.fillStyle = inCombat ? 'rgba(255, 75, 95, 0.36)' : COLORS.enemyBg;
    ctx.fillRect(cellX + 1, cellY + 1, LAYOUT.cellW - 2, LAYOUT.cellH - 2);
    if (inCombat) {
      ctx.strokeStyle = COLORS.danger;
      ctx.lineWidth = 1.5;
      ctx.strokeRect(cellX + 1, cellY + 1, LAYOUT.cellW - 2, LAYOUT.cellH - 2);
    }
    ctx.fillStyle = enemy.stunned > 0 ? COLORS.accent : COLORS.enemyFg;
    ctx.fillText(enemy.glyph, cx, cy);
  }

  // Draw player '@'
  {
    const cellX = LAYOUT.mapX + LAYOUT.mapPadX + p.x * LAYOUT.cellW;
    const cellY = LAYOUT.mapY + LAYOUT.mapPadY + p.y * LAYOUT.cellH;
    const cx = cellX + LAYOUT.cellW / 2;
    const cy = cellY + LAYOUT.cellH / 2 + 1;
    const pulse = 0.85 + 0.15 * Math.sin(elapsedSec * 5);
    ctx.fillStyle = `rgba(29, 108, 224, ${pulse.toFixed(2)})`;
    ctx.fillRect(cellX + 1, cellY + 1, LAYOUT.cellW - 2, LAYOUT.cellH - 2);
    ctx.strokeStyle = '#9ecbff';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(cellX + 1, cellY + 1, LAYOUT.cellW - 2, LAYOUT.cellH - 2);
    ctx.fillStyle = COLORS.playerFg;
    ctx.fillText('@', cx, cy);
  }

  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';

  // 3. Bottom Log & Credits Bar
  drawBox(ctx, LAYOUT.logX, LAYOUT.logY, LAYOUT.logW, LAYOUT.logH, COLORS.panel, COLORS.border);
  const recentLogs = state.logs.slice(-3);
  ctx.font = `12px ${mono}`;
  for (let i = 0; i < recentLogs.length; i++) {
    const line = recentLogs[i];
    if (line.startsWith('FATAL:') || line.startsWith('NO ')) ctx.fillStyle = COLORS.danger;
    else if (line.startsWith('ENCOUNTER:')) ctx.fillStyle = '#ff9b85';
    else if (line.startsWith('TRUE CLUE:') || line.startsWith('FOUND GEAR:') || line.startsWith('QUEST')) ctx.fillStyle = COLORS.good;
    else if (line.startsWith('PASS CHANGED:')) ctx.fillStyle = COLORS.warn;
    else ctx.fillStyle = COLORS.text;
    let display = `> ${line}`;
    while (ctx.measureText(display).width > LAYOUT.logW - 24 && display.length > 10) {
      display = `${display.slice(0, -4)}...`;
    }
    ctx.fillText(display, LAYOUT.logX + 12, LAYOUT.logY + 10 + i * 20);
  }
  ctx.font = `12px ${mono}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText('Keys: Arrows/WASD Move · [1-4] Tactics · E Rest · R Restart · N Next Seed', LAYOUT.logX + 12, LAYOUT.logY + 70);
  ctx.fillStyle = '#7389a6';
  ctx.fillText(CREDITS_LINE, LAYOUT.logX + 12, LAYOUT.logY + 84);

  // 4. Right Status & Tactical Panel
  drawBox(ctx, LAYOUT.panelX, LAYOUT.panelY, LAYOUT.panelW, LAYOUT.panelH, COLORS.panel, COLORS.border);

  const px = LAYOUT.panelX + 14;
  let py = LAYOUT.panelY + 12;

  // Region Header + 1..9 Trail Pips
  ctx.font = `bold 15px ${mono}`;
  ctx.fillStyle = COLORS.accent;
  ctx.fillText(`REGION ${reg.number}/9: ${reg.name}`, px, py);
  py += 22;

  for (let r = 1; r <= TOTAL_REGIONS; r++) {
    const rx = px + (r - 1) * 48;
    const isCur = r === reg.number;
    const isQuestReg = r === state.world.quest.targetRegion;
    const regObj = state.world.regions[r - 1];
    const fill = isCur ? '#22589c' : regObj.transformed ? '#3c2918' : regObj.visited ? '#18283a' : '#0f1620';
    const stroke = isCur ? '#7cc0ff' : isQuestReg ? COLORS.quest : COLORS.border;
    drawBox(ctx, rx, py, 42, 20, fill, stroke);
    ctx.font = `bold 12px ${mono}`;
    ctx.fillStyle = isCur ? '#ffffff' : isQuestReg ? COLORS.quest : COLORS.muted;
    ctx.fillText(isQuestReg ? `${r}!` : `${r}`, rx + (isQuestReg ? 12 : 16), py + 4);
  }
  py += 28;

  // Quest & True Clue
  ctx.font = `bold 13px ${mono}`;
  ctx.fillStyle = COLORS.quest;
  const qBadge = state.world.quest.completed ? '[DONE — RETURN TO R1 <]' : `[OUTWARD -> R${state.world.quest.targetRegion}]`;
  ctx.fillText(`QUEST: ${state.world.quest.short}`, px, py);
  py += 17;
  ctx.font = `12px ${mono}`;
  ctx.fillStyle = state.world.quest.completed ? COLORS.good : COLORS.muted;
  ctx.fillText(`Status: ${qBadge}`, px, py);
  py += 20;

  drawBox(ctx, px - 2, py, LAYOUT.panelW - 24, 52, '#0c1a28', '#2a5673');
  ctx.font = `bold 12px ${mono}`;
  ctx.fillStyle = '#64dfdf';
  ctx.fillText(state.world.clueVerified ? 'TRUE CLUE (CAIRN VERIFIED):' : 'TRUE CLUE (SURVEY NOTE):', px + 6, py + 6);
  ctx.font = `12px ${mono}`;
  ctx.fillStyle = COLORS.text;
  const clueLines = wrapLines(ctx, state.world.clueText, LAYOUT.panelW - 40);
  for (let i = 0; i < Math.min(2, clueLines.length); i++) {
    ctx.fillText(clueLines[i], px + 6, py + 22 + i * 14);
  }
  py += 60;

  // Gear Slots
  ctx.font = `bold 12px ${mono}`;
  ctx.fillStyle = COLORS.muted;
  ctx.fillText('GEAR (gates terrain & unlocks tactics):', px, py);
  py += 17;

  const gearSlots = [
    { code: 'C', name: 'Crampons', owned: p.gear.crampons, r: state.world.gearRegions.crampons },
    { code: 'L', name: 'Lantern', owned: p.gear.lantern, r: state.world.gearRegions.lantern },
    { code: 'P', name: 'Pitons', owned: p.gear.pitons, r: state.world.gearRegions.pitons },
  ];
  for (let i = 0; i < gearSlots.length; i++) {
    const g = gearSlots[i];
    const gx = px + i * 144;
    drawBox(ctx, gx, py, 138, 28, g.owned ? '#133526' : '#111822', g.owned ? COLORS.good : COLORS.border);
    ctx.font = `bold 12px ${mono}`;
    ctx.fillStyle = g.owned ? COLORS.good : COLORS.dim;
    ctx.fillText(`[${g.code}] ${g.name}`, gx + 8, py + 8);
    if (!g.owned) {
      ctx.font = `11px ${mono}`;
      ctx.fillStyle = COLORS.muted;
      ctx.fillText(`R${g.r}`, gx + 114, py + 9);
    }
  }
  py += 36;

  // Vitals & Supplies
  drawBox(ctx, px - 2, py, LAYOUT.panelW - 24, 52, '#0d1520', COLORS.border);
  ctx.font = `bold 13px ${mono}`;
  ctx.fillStyle = p.hp <= 7 ? COLORS.danger : COLORS.good;
  ctx.fillText(`HP ${p.hp}/${p.maxHp}`, px + 8, py + 8);
  // HP Bar
  ctx.fillStyle = '#1b2634';
  ctx.fillRect(px + 92, py + 10, 110, 10);
  ctx.fillStyle = p.hp <= 7 ? COLORS.danger : COLORS.good;
  ctx.fillRect(px + 92, py + 10, Math.max(0, Math.round((110 * p.hp) / p.maxHp)), 10);

  ctx.fillStyle = p.warmth <= 3 ? COLORS.warn : '#7cc0ff';
  ctx.fillText(`WARMTH ${p.warmth}/${p.maxWarmth}`, px + 216, py + 8);

  ctx.font = `12px ${mono}`;
  ctx.fillStyle = COLORS.text;
  ctx.fillText(`Oil: ${p.oil}   Pitons: ${p.pitons}   Rations: ${p.rations}   Foes: ${state.slainCount}`, px + 8, py + 31);
  py += 62;

  // Lower Right Panel: Active Encounter OR Legend/Advice
  if (state.encounter) {
    const enemy = state.encounter.enemy;
    const choices = buildEncounterChoices(state);

    drawBox(ctx, px - 2, py, LAYOUT.panelW - 24, 58, '#2b1218', COLORS.danger);
    ctx.font = `bold 15px ${mono}`;
    ctx.fillStyle = '#ff98a0';
    ctx.fillText(`ENCOUNTER: [${enemy.glyph}] ${enemy.name}`, px + 8, py + 8);
    ctx.font = `12px ${mono}`;
    ctx.fillStyle = COLORS.text;
    const intent = enemy.stunned > 0
      ? `STUNNED (${enemy.stunned}t)`
      : `Intent: Strikes for ${enemy.snared ? Math.max(1, Math.floor(enemy.atk / 2)) : enemy.atk} dmg`;
    ctx.fillText(`Enemy HP: ${enemy.hp}/${enemy.maxHp}  ·  ${intent}`, px + 8, py + 31);

    const rects = getEncounterChoiceRects();
    for (let i = 0; i < choices.length; i++) {
      const ch = choices[i];
      const rc = rects[i];
      const bg = !ch.enabled ? '#12161d' : i === 2 ? '#132a24' : '#162232';
      const br = !ch.enabled ? '#262e3a' : i === 2 ? COLORS.good : COLORS.borderBright;
      drawBox(ctx, rc.x, rc.y, rc.w, rc.h, bg, br);

      ctx.font = `bold 14px ${mono}`;
      ctx.fillStyle = ch.enabled ? COLORS.accent : COLORS.dim;
      ctx.fillText(`[${ch.slot}] ${ch.label}`, rc.x + 10, rc.y + 8);

      ctx.font = `bold 12px ${mono}`;
      ctx.fillStyle = ch.enabled ? (ch.cost === '0 cost' ? COLORS.good : COLORS.warn) : COLORS.dim;
      ctx.fillText(ch.cost, rc.x + rc.w - 86, rc.y + 9);

      ctx.font = `12px ${mono}`;
      ctx.fillStyle = ch.enabled ? COLORS.text : COLORS.dim;
      ctx.fillText(ch.effect, rc.x + 12, rc.y + 32);
    }
  } else {
    drawBox(ctx, px - 2, py, LAYOUT.panelW - 24, 316, '#0d1520', COLORS.border);
    ctx.font = `bold 14px ${mono}`;
    ctx.fillStyle = isReturn ? COLORS.warn : COLORS.accent;
    ctx.fillText(isReturn ? 'RETURN JOURNEY — PASS CHANGED' : 'TRAIL BRIEF & GLYPH KEY', px + 10, py + 12);

    const notes = isReturn
      ? [
          state.world.quest.returnReason,
          `Changed tiles (${reg.changedTiles.size} here) are tinted on map.`,
          'Descend West (<) back to Region 1 Timberline Gate!',
          'Your lit braziers (*) and pitons (+) remain rigged.',
        ]
      : [
          'Ordinary creatures trigger tactical choices [1-4].',
          'Gear gates terrain AND unlocks special tactics.',
          'Follow the True Clue to the quest in R7-R9, then return.',
        ];
    ctx.font = `12px ${mono}`;
    ctx.fillStyle = COLORS.text;
    let ny = py + 38;
    for (const line of notes) {
      for (const wrapped of wrapLines(ctx, line, LAYOUT.panelW - 48)) {
        ctx.fillText(`• ${wrapped}`, px + 10, ny);
        ny += 18;
      }
      ny += 2;
    }

    ny += 10;
    ctx.font = `bold 12px ${mono}`;
    ctx.fillStyle = COLORS.muted;
    ctx.fillText('ASCII MAP LEGEND:', px + 10, ny);
    ny += 20;
    const legend = [
      ['@', 'You (Adventurer)', COLORS.playerFg],
      ['< >', 'Pass Gates (West / East)', COLORS.accent],
      ['=', 'Glazed Ice (needs Crampons [C])', COLORS.ice],
      ['%', 'Shadow Mist (needs Lantern [L])', COLORS.mist],
      ['H / +', 'Sheer Drop / Rigged Rope [P]', COLORS.rope],
      ['*', 'Shelter Brazier (+Warmth/HP)', '#ffd166'],
      ['?', 'Trailhead Cairn (True Clue)', '#64dfdf'],
      ['& X W', 'Seed Quest Target', COLORS.quest],
      ['k r b g s', 'Mountain Creatures', COLORS.enemyFg],
    ];
    ctx.font = `12px ${mono}`;
    for (const [glyph, desc, col] of legend) {
      ctx.fillStyle = col;
      ctx.fillText(glyph, px + 12, ny);
      ctx.fillStyle = COLORS.text;
      ctx.fillText(desc, px + 88, ny);
      ny += 17;
    }
  }

  // 5. Run Outcome Overlay on DEAD or VICTORY
  if (state.status !== 'PLAYING' && state.outcome) {
    const o = state.outcome;
    const win = state.status === 'VICTORY';
    const ox = LAYOUT.mapX + 64;
    const oy = LAYOUT.mapY + 108;
    const ow = mapBoxW - 128;
    const oh = 310;

    drawBox(ctx, ox, oy, ow, oh, win ? 'rgba(13, 35, 28, 0.96)' : 'rgba(34, 14, 18, 0.96)', win ? COLORS.good : COLORS.danger);
    ctx.font = `bold 24px ${mono}`;
    ctx.fillStyle = win ? COLORS.good : COLORS.danger;
    ctx.fillText(o.result, ox + 28, oy + 26);

    ctx.font = `14px ${mono}`;
    ctx.fillStyle = COLORS.text;
    const causeLines = wrapLines(ctx, `Outcome: ${o.cause}`, ow - 56);
    let cy = oy + 68;
    for (const line of causeLines) {
      ctx.fillText(line, ox + 28, cy);
      cy += 22;
    }

    const stats = [
      `Seed: #${state.world.seed}   Phase: ${o.phase}`,
      `Ended in: Region ${o.region}/9 (${o.regionName})`,
      `Furthest Region Reached: ${o.furthestRegion}/9`,
      `Quest: ${o.questTitle} (${o.questDone ? 'COMPLETED' : 'INCOMPLETE'})`,
      `Turns Survived: ${o.turns}   Foes Defeated: ${o.slain}`,
      `Gear Held: ${[p.gear.crampons && 'Crampons', p.gear.lantern && 'Lantern', p.gear.pitons && 'Pitons'].filter(Boolean).join(', ') || 'None'}`,
    ];
    cy += 10;
    ctx.font = `13px ${mono}`;
    ctx.fillStyle = '#d3e2f4';
    for (const s of stats) {
      ctx.fillText(s, ox + 28, cy);
      cy += 22;
    }

    ctx.font = `bold 14px ${mono}`;
    ctx.fillStyle = COLORS.accent;
    ctx.fillText('Press [R] to retry this seed or [N] for a new mountain pass.', ox + 28, oy + oh - 36);
  }
}
