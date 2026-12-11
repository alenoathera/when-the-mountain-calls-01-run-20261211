// Deterministic seeded PRNG (mulberry32) so every seed generates an identical mountain pass.

export function normalizeSeed(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 4201;
  const u = Math.abs(Math.floor(n)) >>> 0;
  return u === 0 ? 4201 : u;
}

export function createRng(seed) {
  let state = normalizeSeed(seed);

  function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min, max) {
    return min + Math.floor(next() * (max - min + 1));
  }

  function pick(items) {
    return items[Math.floor(next() * items.length)];
  }

  function chance(prob) {
    return next() < prob;
  }

  function shuffle(items) {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  return { next, int, pick, chance, shuffle };
}
