/* Derp Racing: rider stats, bike names, paints, perks and the upgrade catalogue. */
export const RIDERS = {
  penguin: { bike: 'FROSTBITE GT', cls: 'ALL-ROUNDER', desc: 'Cool under pressure. Solid at everything, and his armored hull shrugs off hits.', stats: { speed: 3, accel: 3, handling: 3, weight: 4 }, perk: 'armor', paints: [0x2b3350, 0x1f7ad8, 0xe8e8f0, 0x2a9a6a] },
  hamster: { bike: 'VOLT RUNNER', cls: 'LIGHT CLASS', desc: 'Tiny, twitchy and way too fast off the line. Corners like a dream, but bumps send him flying.', stats: { speed: 3, accel: 5, handling: 5, weight: 1 }, perk: 'turbo', paints: [0xe0802e, 0x2b9bff, 0x9b5cff, 0x25d07a] },
  duck: { bike: 'GOLDEN LANCE', cls: 'SPEED CLASS', desc: 'A knight with a need for speed. Highest top speed and grippy tyres, a bit slow to get going.', stats: { speed: 5, accel: 2, handling: 4, weight: 3 }, perk: 'grip', paints: [0xf2c230, 0xd8322c, 0x2a2a3a, 0xff7ab8] },
  capybara: { bike: 'MUDSLIDE X', cls: 'HEAVY CLASS', desc: 'Calm, heavy and armed to the teeth. Starts with a bigger rocket pod. Nobody pushes Kapow around.', stats: { speed: 4, accel: 2, handling: 2, weight: 5 }, perk: 'rocket', paints: [0x8c3a2c, 0x3a5a2c, 0x2e2e36, 0xd89a3a] },
};

/** Every upgrade: max level and a short text per level (what the NEXT level gives). */
export const UPGRADES = [
  { id: 'rocket', name: 'ROCKET POD', color: '#ff4d6d', max: 3, kind: 'active', lv: ['1 homing rocket per shot', '2 homing rockets per shot', '3 smart rockets that lock on harder'] },
  { id: 'shield', name: 'SHIELD DOME', color: '#3ad8ff', max: 3, kind: 'active', lv: ['Blocks hits for 3 s', 'Blocks hits for 4.5 s, faster recharge', 'Blocks hits for 5 s and REFLECTS rockets'] },
  { id: 'turbo', name: 'TURBO', color: '#ffb02e', max: 3, kind: 'active', lv: ['Boost +30% speed', 'Boost +40%, drains slower', 'Boost +50% and rams rivals aside'] },
  { id: 'engine', name: 'ENGINE TUNE', color: '#ff7a3a', max: 3, kind: 'passive', lv: ['+5% top speed', '+10% top speed', '+15% top speed'] },
  { id: 'grip', name: 'GRIP TYRES', color: '#8af06a', max: 2, kind: 'passive', lv: ['Sharper steering, less wall slowdown', 'Glued to the road in every corner'] },
  { id: 'armor', name: 'ARMOR PLATING', color: '#b8c0d8', max: 2, kind: 'passive', lv: ['Spin-outs 35% shorter', 'Spin-outs 60% shorter, keep more speed'] },
  { id: 'magnet', name: 'CORE MAGNET', color: '#ffe14f', max: 2, kind: 'passive', lv: ['Pulls in energy cores from farther', 'Huge pull: cores fly to you'] },
  { id: 'mines', name: 'MINE DROPPER', color: '#c06aff', max: 2, kind: 'passive', lv: ['Every rocket shot also drops a mine behind you', 'Drops 2 mines per shot'] },
  { id: 'emp', name: 'EMP BURST', color: '#6af0ff', max: 2, kind: 'passive', lv: ['When your shield ends, an EMP slows rivals near you', 'Bigger EMP, slows them longer'] },
  { id: 'slip', name: 'SLIPSTREAM', color: '#9ad8ff', max: 2, kind: 'passive', lv: ['Drafting behind rivals: +speed and boost charge', 'Double slipstream power'] },
  { id: 'drift', name: 'DRIFT CHARGER', color: '#ff4fd8', max: 2, kind: 'passive', lv: ['Drifting fills your boost meter', 'Drifts fill boost faster + longer mini-turbo'] },
  { id: 'ammo', name: 'AMMO BELT', color: '#d8a84a', max: 2, kind: 'passive', lv: ['+1 rocket stored, faster reload', '+2 rockets stored, fastest reload'] },
];
export const upgradeById = (id) => UPGRADES.find((u) => u.id === id);

/** Base levels everybody starts with (rockets, shield and turbo always work at level 1). */
export function startLevels(char) {
  const L = Object.fromEntries(UPGRADES.map((u) => [u.id, 0]));
  L.rocket = 1; L.shield = 1; L.turbo = 1;
  const perk = RIDERS[char].perk;
  L[perk] = Math.min(upgradeById(perk).max, L[perk] + 1);
  return L;
}

/** Three random different upgrades that are not maxed yet. */
export function rollUpgrades(levels, rnd = Math.random) {
  const pool = UPGRADES.filter((u) => levels[u.id] < u.max);
  const out = [];
  while (out.length < 3 && pool.length) {
    // actives a bit more likely so the buttons keep getting better
    const w = pool.map((u) => (u.kind === 'active' ? 1.5 : 1));
    let r = rnd() * w.reduce((a, b) => a + b, 0), i = 0;
    while (r > w[i]) { r -= w[i]; i++; }
    out.push(pool.splice(Math.min(i, pool.length - 1), 1)[0].id);
  }
  return out;
}

export const ICONS = {
  rocket: '<svg viewBox="0 0 64 64"><path d="M14 50l6-14 26-26c4-4 10-4 10-4s0 6-4 10L26 42l-14 6z" fill="#fff"/><circle cx="40" cy="24" r="5" fill="#ff4d6d"/><path d="M14 50l-6 8 10-4" fill="#ffb02e"/><path d="M20 36l-8-2 8-8 6 2zM28 44l2 8 8-8-2-6z" fill="#ff4d6d"/></svg>',
  shield: '<svg viewBox="0 0 64 64"><path d="M32 6l22 8v16c0 14-10 24-22 28C20 54 10 44 10 30V14z" fill="#4fe8ff" fill-opacity=".35" stroke="#fff" stroke-width="4"/><path d="M24 32l6 6 12-14" stroke="#fff" stroke-width="5" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  turbo: '<svg viewBox="0 0 64 64"><path d="M36 4L12 36h16l-4 24 26-34H34z" fill="#ffd24f" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>',
  engine: '<svg viewBox="0 0 64 64"><circle cx="32" cy="34" r="22" fill="none" stroke="#fff" stroke-width="5"/><path d="M32 34L46 20" stroke="#ff7a3a" stroke-width="6" stroke-linecap="round"/><circle cx="32" cy="34" r="5" fill="#fff"/><path d="M14 46h6M44 46h6M32 16v6" stroke="#fff" stroke-width="4" stroke-linecap="round"/></svg>',
  grip: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="24" fill="#222" stroke="#fff" stroke-width="4"/><circle cx="32" cy="32" r="10" fill="none" stroke="#8af06a" stroke-width="5"/><path d="M32 8v8M32 48v8M8 32h8M48 32h8M15 15l6 6M43 43l6 6M49 15l-6 6M21 43l-6 6" stroke="#fff" stroke-width="4"/></svg>',
  armor: '<svg viewBox="0 0 64 64"><path d="M10 14h44v16c0 14-10 22-22 28C20 52 10 44 10 30z" fill="#b8c0d8" stroke="#fff" stroke-width="4"/><path d="M10 26h44M32 14v42" stroke="#6a7088" stroke-width="4"/><circle cx="20" cy="20" r="2.5" fill="#6a7088"/><circle cx="44" cy="20" r="2.5" fill="#6a7088"/></svg>',
  magnet: '<svg viewBox="0 0 64 64"><path d="M14 10v20a18 18 0 0 0 36 0V10H38v20a6 6 0 0 1-12 0V10z" fill="#ff4d6d" stroke="#fff" stroke-width="3"/><path d="M14 10h12v8H14zM38 10h12v8H38z" fill="#e8e8f0"/><path d="M6 52l6-6M58 52l-6-6M32 62v-6" stroke="#ffe14f" stroke-width="4" stroke-linecap="round"/></svg>',
  mines: '<svg viewBox="0 0 64 64"><circle cx="32" cy="36" r="16" fill="#3a3550" stroke="#fff" stroke-width="4"/><path d="M32 12v8M14 20l6 6M50 20l-6 6M8 36h8M48 36h8" stroke="#fff" stroke-width="4" stroke-linecap="round"/><circle cx="32" cy="36" r="6" fill="#ff4d6d"/></svg>',
  emp: '<svg viewBox="0 0 64 64"><circle cx="32" cy="32" r="8" fill="#6af0ff"/><circle cx="32" cy="32" r="17" fill="none" stroke="#6af0ff" stroke-width="4" stroke-dasharray="6 5"/><circle cx="32" cy="32" r="27" fill="none" stroke="#fff" stroke-width="3" stroke-dasharray="4 8"/></svg>',
  slip: '<svg viewBox="0 0 64 64"><path d="M6 20h30M14 32h40M6 44h30" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M40 12l14 8-14 8M44 36l14 8-14 8" fill="none" stroke="#9ad8ff" stroke-width="5" stroke-linejoin="round"/></svg>',
  drift: '<svg viewBox="0 0 64 64"><path d="M10 50C20 20 44 44 54 14" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round"/><path d="M8 40c6 4 10 4 14 0M16 54c6 2 10 0 12-4" stroke="#ff4fd8" stroke-width="4" fill="none" stroke-linecap="round"/><circle cx="54" cy="14" r="6" fill="#ff4fd8"/></svg>',
  ammo: '<svg viewBox="0 0 64 64"><g fill="#d8a84a" stroke="#fff" stroke-width="3"><rect x="10" y="20" width="10" height="34" rx="3"/><rect x="27" y="14" width="10" height="40" rx="3"/><rect x="44" y="20" width="10" height="34" rx="3"/></g><path d="M10 26h10M27 20h10M44 26h10" stroke="#ff4d6d" stroke-width="5"/></svg>',
  boost: '<svg viewBox="0 0 64 64"><path d="M36 4L12 36h16l-4 24 26-34H34z" fill="#ffd24f" stroke="#fff" stroke-width="3" stroke-linejoin="round"/></svg>',
};
