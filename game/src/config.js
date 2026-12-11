// Static configuration, layout geometry, glyph tables, gear metadata, and region themes.

export const CANVAS_WIDTH = 1280;
export const CANVAS_HEIGHT = 720;
export const FIXED_DT = 1 / 60;

export const MAP_COLS = 36;
export const MAP_ROWS = 21;
export const TOTAL_REGIONS = 9;
export const DEFAULT_SEED = 4201;

export const LAYOUT = {
  headerH: 46,
  mapX: 16,
  mapY: 54,
  cellW: 21,
  cellH: 25,
  mapPadX: 10,
  mapPadY: 8,
  panelX: 806,
  panelY: 54,
  panelW: 458,
  panelH: 650,
  logX: 16,
  logY: 604,
  logW: 778,
  logH: 100,
};

export const COLORS = {
  bg: '#0b1017',
  panel: '#101822',
  panelAlt: '#142030',
  border: '#2b3e56',
  borderBright: '#4b6b92',
  text: '#dbe6f5',
  muted: '#8aa0bc',
  dim: '#586c85',
  accent: '#ffe066',
  playerFg: '#ffffff',
  playerBg: '#1d6ce0',
  enemyFg: '#ff7070',
  enemyBg: 'rgba(220, 60, 60, 0.24)',
  changedBg: 'rgba(240, 140, 50, 0.22)',
  meltBg: 'rgba(64, 190, 255, 0.20)',
  good: '#5ee39b',
  warn: '#ffb454',
  danger: '#ff5d6c',
  ice: '#7ee6ff',
  mist: '#b18cff',
  rope: '#f3ae4e',
  quest: '#ff85c8',
};

export const TILES = {
  WALL: '#',
  TRAIL: '.',
  RUBBLE: ',',
  ICE: '=',
  MIST: '%',
  DROP: 'H',
  RIGGED: '+',
  CHASM: '~',
  CRAG: '^',
  BRAZIER: '*',
  CAIRN: '?',
  GATE_WEST: '<',
  GATE_EAST: '>',
  GEAR_CRAMPONS: 'C',
  GEAR_LANTERN: 'L',
  GEAR_PITONS: 'P',
  CACHE: '$',
  QUEST_RELIC: '&',
  QUEST_CURSE: 'X',
  QUEST_BEAST: 'W',
};

export const REGION_NAMES = [
  'Timberline Gate',
  'Scree Switchback',
  'Lichen Hollow',
  'Wind-Shear Ledge',
  'Glacier Span',
  'Iron-Vein Gallery',
  'Frostbite Chimney',
  'Bell-Cairn Saddle',
  'Summit Sanctum',
];

export const QUEST_TYPES = {
  RELIC: {
    id: 'RELIC',
    title: 'Recover the Sun-Dial Relic',
    short: 'RELIC — Recover Sun-Dial',
    glyph: '&',
    returnReason: 'Taking the Sun-Dial collapsed stone bridges behind you.',
  },
  CURSE: {
    id: 'CURSE',
    title: 'Break the Rime-Ward Curse',
    short: 'CURSE — Shatter Rime-Ward',
    glyph: 'X',
    returnReason: 'Shattering the Rime-Ward thawed glaciers into raging rapids.',
  },
  BEAST: {
    id: 'BEAST',
    title: 'Drive Out the Crag-Wyrm',
    short: 'BEAST — Drive Out Crag-Wyrm',
    glyph: 'W',
    returnReason: 'The fleeing Crag-Wyrm tore rockfalls across your outward trail.',
  },
};

export const GEAR_INFO = {
  crampons: {
    key: 'crampons',
    code: 'C',
    name: 'Steel Crampons',
    gateDesc: 'Crosses Glazed Ice (=) safely; unlocks Ice-Kick.',
  },
  lantern: {
    key: 'lantern',
    code: 'L',
    name: 'Storm-Lantern',
    gateDesc: 'Pierces Shadow Mist (%); unlocks Flare-Blind.',
  },
  pitons: {
    key: 'pitons',
    code: 'P',
    name: 'Pitons & Rope',
    gateDesc: 'Rigs Sheer Drops (H) shortcuts; unlocks Piton-Snare.',
  },
};

export const ENEMY_TYPES = {
  stalker: {
    id: 'stalker',
    glyph: 'k',
    name: 'Scree Stalker',
    maxHp: 9,
    atk: 3,
    appeasable: false,
    weakTo: 'crampons',
    note: 'Leaps from loose scree; vulnerable to Ice-Kick shove.',
  },
  hound: {
    id: 'hound',
    glyph: 'r',
    name: 'Rime Hound',
    maxHp: 8,
    atk: 3,
    appeasable: true,
    weakTo: 'lantern',
    note: 'Hungry pack hunter; flees for 1 Ration or Lantern Flare.',
  },
  borer: {
    id: 'borer',
    glyph: 'b',
    name: 'Ice Borer',
    maxHp: 11,
    atk: 4,
    appeasable: false,
    weakTo: 'pitons',
    note: 'Thick frost carapace; Piton-Snare halves its strike.',
  },
  harpy: {
    id: 'harpy',
    glyph: 'g',
    name: 'Gale Harpy',
    maxHp: 9,
    atk: 4,
    appeasable: false,
    weakTo: 'lantern',
    note: 'Rides ridge gusts; Lantern Flare blinds it for 2 turns.',
  },
  sentinel: {
    id: 'sentinel',
    glyph: 's',
    name: 'Cairn Sentinel',
    maxHp: 13,
    atk: 5,
    appeasable: false,
    weakTo: 'pitons',
    note: 'Ancient slate warden; slow to turn against Outflank.',
  },
  wisp: {
    id: 'wisp',
    glyph: 'w',
    name: 'Thaw Wisp',
    maxHp: 8,
    atk: 4,
    appeasable: false,
    weakTo: 'lantern',
    note: 'Born of melted rime-ice on the return descent.',
  },
};

export const CREDITS_LINE = 'CREDITS: Original ASCII & Code by alenoathera (MIT) · Zero-Net Offline';
