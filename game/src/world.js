// World: the seeded mountain pass, its rules and its turns. Pure logic, no DOM:
// the browser renders this state, and the autopilot plays it, but nothing here touches
// the page. One seed builds one mountain; one turn is one keyboard step.
import {
  ENCOUNTERS, GEAR, MAP_H, MAP_W, MAX_HP, MAX_WARMTH, QUESTS, REGION_NAMES,
  TILE, gearForTerrain, regionOf, regionRect,
} from './config.js';
import { createRandom } from './random.js';

const key = (x, y) => `${x},${y}`;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** A free snow tile inside a region, away from the protected tiles. */
function freeTileIn(rng, world, region, avoid) {
  const r = regionRect(region);
  for (let tries = 0; tries < 60; tries += 1) {
    const x = rng.range(r.x0 + 1, r.x1 - 1);
    const y = rng.range(r.y0 + 1, r.y1 - 1);
    if (world.grid[y][x] !== TILE.SNOW) continue;
    if (avoid.has(key(x, y))) continue;
    if (world.items.has(key(x, y))) continue;
    if (world.creatures.some((c) => c.x === x && c.y === y)) continue;
    return { x, y };
  }
  return null;
}

/** A patch of `glyph` tiles around (x, y), staying on snow inside the map. */
function paintPatch(world, x, y, glyph, n, rng) {
  let placed = 0;
  let cx = x;
  let cy = y;
  for (let i = 0; i < n * 3 && placed < n; i += 1) {
    if (cx > 0 && cy > 0 && cx < MAP_W - 1 && cy < MAP_H - 1 && world.grid[cy][cx] === TILE.SNOW) {
      world.grid[cy][cx] = glyph;
      placed += 1;
    }
    const d = DIRS[rng.int(4)];
    cx += d[0];
    cy += d[1];
  }
}

/**
 * Breadth-first reachability with the gear the player actually carries: the ground
 * this run can walk right now. Creatures are ignored (they move).
 */
export function reachableWithGear(world, sx, sy) {
  const seen = new Set([key(sx, sy)]);
  const queue = [[sx, sy]];
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      const k = key(nx, ny);
      if (seen.has(k)) continue;
      if (!canEnterNow(world, nx, ny).ok) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

/** Whether a terrain glyph can ever be entered (with the right gear). */
function terrainEnterable(ch) {
  return ch !== TILE.WALL && ch !== TILE.PINE && ch !== TILE.PEAK;
}

/** Whether the player, with their current gear, may step onto (x, y) right now. */
function canEnterNow(world, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return { ok: false, why: 'The mountain ends there.' };
  const ch = world.grid[y][x];
  if (ch === TILE.WALL || ch === TILE.PINE || ch === TILE.PEAK) return { ok: false, why: 'No way through there.' };
  const need = gearForTerrain(ch);
  if (need && !world.gear.has(need)) {
    return { ok: false, why: `Blocked: ${terrainName(ch)} — you need ${GEAR[need].name}.` };
  }
  if (ch === TILE.SHRINE && world.quest.kind === 'curse' && !world.quest.done && !world.gear.has('wardcharm')) {
    return { ok: false, why: 'The curse repels you — you need the Ward-charm.' };
  }
  return { ok: true, why: '' };
}

function terrainName(ch) {
  if (ch === TILE.ICE) return 'black ice';
  if (ch === TILE.ROCKFALL) return 'a rockfall';
  if (ch === TILE.CLIFF) return 'a cliff';
  if (ch === TILE.CREVASSE) return 'a dark crevasse';
  return 'that ground';
}

/**
 * Carve snow from the nearest tile reachable from (fromX, fromY) to (toX, toY),
 * walking from the target back toward the start, so the run stays winnable.
 * In generation the start is home and the target is a key tile; on the return
 * journey the start is where you stand and the target is home.
 */
function carveGearless(world, fromX, fromY, toX, toY, protectedTiles) {
  const seen = reachableGearless(world, fromX, fromY);
  if (seen.has(key(toX, toY))) return;
  let x = toX;
  let y = toY;
  let guard = 0;
  while (!seen.has(key(x, y)) && guard < 200) {
    guard += 1;
    if (!protectedTiles.has(key(x, y))) world.grid[y][x] = TILE.SNOW;
    if (Math.abs(x - fromX) > Math.abs(y - fromY)) x += Math.sign(fromX - x);
    else y += Math.sign(fromY - y);
  }
}

/**
 * Breadth-first reachability with NO gear: ice, rockfall, cliffs and crevasses are
 * walls, so this is the ground a player who has found nothing yet can walk.
 */
export function reachableGearless(world, sx, sy) {
  const blocked = new Set([TILE.WALL, TILE.PINE, TILE.PEAK, TILE.ICE, TILE.ROCKFALL, TILE.CLIFF, TILE.CREVASSE]);
  const seen = new Set([key(sx, sy)]);
  const queue = [[sx, sy]];
  while (queue.length > 0) {
    const [x, y] = queue.shift();
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= MAP_W || ny >= MAP_H) continue;
      const k = key(nx, ny);
      if (seen.has(k) || blocked.has(world.grid[ny][nx])) continue;
      seen.add(k);
      queue.push([nx, ny]);
    }
  }
  return seen;
}

export function createWorld(seed) {
  const rng = createRandom(seed);
  const world = {
    seed,
    rng,
    grid: [],
    player: { x: 0, y: 0 },
    home: { x: 0, y: 0 },
    sign: { x: 0, y: 0 },
    cairns: [],
    quest: { kind: '', region: 0, target: { x: 0, y: 0 }, done: false },
    clue: null,
    clueFound: false,
    gear: new Set(),
    items: new Map(),
    creatures: [],
    hp: MAX_HP,
    warmth: MAX_WARMTH,
    rations: 4,
    turns: 0,
    phase: 'outbound',
    cause: '',
    log: [],
    encounter: null,
    revealedGear: null,
    changed: new Set(),
    returnChanges: [],
    stats: { regionsVisited: new Set([0]), gearFound: 0, encounters: 0, driven: 0, rationsEaten: 0 },
    fires: [],
  };
  genWorld(world, rng);
  return world;
}

function genWorld(world, rng) {
  const g = [];
  for (let y = 0; y < MAP_H; y += 1) {
    g.push(new Array(MAP_W).fill(TILE.SNOW));
  }
  for (let x = 0; x < MAP_W; x += 1) {
    g[0][x] = TILE.WALL;
    g[MAP_H - 1][x] = TILE.WALL;
  }
  for (let y = 0; y < MAP_H; y += 1) {
    g[y][0] = TILE.WALL;
    g[y][MAP_W - 1] = TILE.WALL;
  }
  // Inner walls between the nine regions, with one gate per shared edge.
  const gates = [];
  for (const wx of [19, 38]) {
    for (let ry = 0; ry < 3; ry += 1) {
      for (let y = 1 + ry * 9; y <= 8 + ry * 9; y += 1) g[y][wx] = TILE.WALL;
      const gy = rng.range(2 + ry * 9, 7 + ry * 9);
      g[gy][wx] = TILE.GATE;
      gates.push({ x: wx, y: gy, vertical: true, regions: [ry * 3, ry * 3 + 1] });
    }
  }
  for (const wy of [9, 18]) {
    for (let rx = 0; rx < 3; rx += 1) {
      for (let x = 1 + rx * 19; x <= 18 + rx * 19; x += 1) g[wy][x] = TILE.WALL;
      const gx = rng.range(2 + rx * 19, 17 + rx * 19);
      g[wy][gx] = TILE.GATE;
      gates.push({ x: gx, y: wy, vertical: false, regions: [rx, rx + 3] });
    }
  }
  world.gates = gates;
  world.grid = g;

  // Home (Pine Gate) and the signpost in region 1.
  const r1 = regionRect(0);
  world.home = { x: rng.range(r1.x0 + 1, r1.x0 + 4), y: rng.range(r1.y0 + 1, r1.y0 + 3) };
  g[world.home.y][world.home.x] = TILE.HOME;
  world.player = { ...world.home };
  const signSpots = [];
  for (const [dx, dy] of DIRS) signSpots.push({ x: world.home.x + dx, y: world.home.y + dy });
  const signAt = rng.pick(signSpots);
  world.sign = signAt;
  g[signAt.y][signAt.x] = TILE.SIGN;

  // The quest: one of three, its target in a far region (5-9).
  const questKind = rng.pick(['relic', 'curse', 'beast']);
  const questRegion = rng.pick([4, 5, 6, 7, 8]);
  world.quest.kind = questKind;
  world.quest.region = questRegion;
  const qr = regionRect(questRegion);
  const targetAt = { x: rng.range(qr.x0 + 2, qr.x1 - 2), y: rng.range(qr.y0 + 1, qr.y1 - 1) };
  world.quest.target = targetAt;
  const qdef = QUESTS[questKind];
  world.quest.clueText = qdef.clue(REGION_NAMES[questRegion], questRegion + 1);
  if (questKind === 'beast') {
    world.creatures.push({ id: 1, kind: 'beast', x: targetAt.x, y: targetAt.y });
  } else {
    g[targetAt.y][targetAt.x] = qdef.targetGlyph;
  }

  // Scatter terrain: pines, peaks, snow, ice, rockfall, cliffs, crevasses, campfires.
  const protectedTiles = new Set([key(world.home.x, world.home.y), key(signAt.x, signAt.y), key(targetAt.x, targetAt.y)]);
  for (let region = 0; region < 9; region += 1) {
    const rect = regionRect(region);
    const scatter = (glyph, n) => {
      for (let i = 0; i < n; i += 1) {
        const x = rng.range(rect.x0, rect.x1);
        const y = rng.range(rect.y0, rect.y1);
        if (g[y][x] === TILE.SNOW && !protectedTiles.has(key(x, y))) g[y][x] = glyph;
      }
    };
    scatter(TILE.PINE, rng.range(6, 10));
    scatter(TILE.PEAK, rng.range(2, 4));
    if (region > 0) {
      const px = rng.range(rect.x0 + 2, rect.x1 - 2);
      const py = rng.range(rect.y0 + 1, rect.y1 - 1);
      paintPatch(world, px, py, TILE.DEEP, rng.range(4, 7), rng);
      const ix = rng.range(rect.x0 + 2, rect.x1 - 2);
      const iy = rng.range(rect.y0 + 1, rect.y1 - 1);
      paintPatch(world, ix, iy, TILE.ICE, rng.range(3, 5), rng);
      if (rng.next() < 0.6) {
        const fx = rng.range(rect.x0 + 2, rect.x1 - 2);
        const fy = rng.range(rect.y0 + 1, rect.y1 - 1);
        paintPatch(world, fx, fy, TILE.ROCKFALL, rng.range(2, 4), rng);
      }
      if (rng.next() < 0.5) scatter(TILE.CLIFF, rng.range(1, 2));
    }
  }
  // Two dark crevasses, in two seeded regions.
  for (const region of rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 2)) {
    const rect = regionRect(region);
    paintPatch(world, rng.range(rect.x0 + 3, rect.x1 - 3), rng.range(rect.y0 + 1, rect.y1 - 1), TILE.CREVASSE, rng.range(2, 3), rng);
  }
  // Campfires: eight fires over nine regions, so a fire is never far — the
  // mountain is cold, and a long stretch without one is a death sentence.
  const fireRegions = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 8);
  for (const region of fireRegions) {
    const at = freeTileIn(rng, world, region, protectedTiles);
    if (at) {
      g[at.y][at.x] = TILE.FIRE;
      world.fires.push(at);
    }
  }

  // Gear: one piece per region across regions 2-9, shuffled so the route varies.
  const gearRegions = rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 7);
  const gearIds = rng.shuffle(Object.keys(GEAR));
  gearIds.forEach((id, i) => {
    const at = freeTileIn(rng, world, gearRegions[i], protectedTiles);
    if (at) world.items.set(key(at.x, at.y), { kind: 'gear', id });
  });
  // Rations scattered.
  for (let i = 0; i < 6; i += 1) {
    const region = rng.int(9);
    const at = freeTileIn(rng, world, region, protectedTiles);
    if (at) world.items.set(key(at.x, at.y), { kind: 'ration' });
  }
  // False clues: two old cairns that lie about where the quest is.
  const cairnRegions = rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8].filter((r) => r !== questRegion)).slice(0, 2);
  for (const region of cairnRegions) {
    const at = freeTileIn(rng, world, region, protectedTiles);
    if (at) {
      g[at.y][at.x] = TILE.CAIRN;
      world.cairns.push({ ...at, region });
    }
  }
  // Ordinary creatures wandering the pass.
  let nextId = 2;
  const spawn = (kind, n) => {
    for (let i = 0; i < n; i += 1) {
      const region = rng.pick([1, 2, 3, 4, 5, 6, 7, 8]);
      const at = freeTileIn(rng, world, region, protectedTiles);
      if (at) world.creatures.push({ id: nextId, kind, x: at.x, y: at.y });
      nextId += 1;
    }
  };
  spawn('wolf', 3);
  spawn('wraith', 1);
  spawn('troll', 1);
  spawn('crow', 2);

  // Safety net: every key tile must be reachable from home with NO gear yet, so the
  // run can never soft-lock before the player finds their first tool. Gear gates only
  // the quest's last step (the relic's ice ring, the shrine's ward, the beast), never
  // the way to the gear itself. The relic's ice ring is painted after this carve, so
  // it stays a real gate: the bell needs crampons, and crampons are always reachable.
  const keys = [world.sign, ...world.fires, ...world.gates];
  for (const item of world.items.keys()) {
    const [x, y] = item.split(',').map(Number);
    keys.push({ x, y });
  }
  for (const t of keys) carveGearless(world, world.home.x, world.home.y, t.x, t.y, protectedTiles);
  if (questKind === 'relic') {
    for (const [dx, dy] of DIRS) {
      const nx = targetAt.x + dx;
      const ny = targetAt.y + dy;
      if (world.grid[ny]?.[nx] === TILE.SNOW) world.grid[ny][nx] = TILE.ICE;
    }
  }

  world.log.push(`Seed ${world.seed} — ${QUESTS[questKind].name}.`);
  world.log.push('Read the signpost at Pine Gate. It tells the truth.');
  world.log.push('Move with arrows / WASD / HJKL. Q eats a ration. . waits.');
}

/** The creature standing on (x, y), if any. */
export function creatureAt(world, x, y) {
  return world.creatures.find((c) => c.x === x && c.y === y) ?? null;
}

function nearFire(world, x, y) {
  return DIRS.some(([dx, dy]) => world.grid[y + dy]?.[x + dx] === TILE.FIRE);
}

function onFire(world, x, y) {
  return world.grid[y][x] === TILE.FIRE;
}

/** One cold tick after the player's action: fire warms, snow chills, 0 warmth bites. */
function coldTick(world) {
  const { x, y } = world.player;
  if (onFire(world, x, y)) {
    world.warmth = Math.min(MAX_WARMTH, world.warmth + 3);
  } else if (nearFire(world, x, y)) {
    // Sheltered by the fire: no chill this turn.
  } else {
    const deep = world.grid[y][x] === TILE.DEEP && !world.gear.has('snowshoes');
    world.warmth -= deep ? 2 : 1;
  }
  if (world.warmth <= 0) {
    world.warmth = 0;
    world.hp -= 1;
    world.cause = 'frozen in the Whiteout';
    world.log.push('The cold bites deep. -1 HP.');
    if (world.hp <= 0) die(world);
  }
}

/** Creatures take one step: toward the player when close, else a seeded wander. */
function moveCreatures(world) {
  for (const c of world.creatures) {
    if (world.phase === 'dead' || world.phase === 'won') return;
    const dist = Math.abs(c.x - world.player.x) + Math.abs(c.y - world.player.y);
    let step = null;
    if (dist <= 6 && dist > 1) {
      // Step toward the player along the shortest open line.
      const options = DIRS.map(([dx, dy]) => ({ x: c.x + dx, y: c.y + dy }))
        .filter((t) => creatureStepOk(world, t.x, t.y));
      options.sort((a, b) =>
        (Math.abs(a.x - world.player.x) + Math.abs(a.y - world.player.y)) -
        (Math.abs(b.x - world.player.x) + Math.abs(b.y - world.player.y)));
      step = options[0] ?? null;
      if (step && Math.abs(step.x - world.player.x) + Math.abs(step.y - world.player.y) >= dist) step = null;
    }
    if (!step && world.rng.next() < 0.7) {
      const d = DIRS[world.rng.int(4)];
      const nx = c.x + d[0];
      const ny = c.y + d[1];
      if (creatureStepOk(world, nx, ny)) step = { x: nx, y: ny };
    }
    if (step) {
      c.x = step.x;
      c.y = step.y;
    }
  }
}

function creatureStepOk(world, x, y) {
  if (x < 0 || y < 0 || x >= MAP_W || y >= MAP_H) return false;
  const ch = world.grid[y][x];
  if (!terrainEnterable(ch)) return false;
  if (ch === TILE.HOME || ch === TILE.RELIC || ch === TILE.SHRINE) return false;
  if (world.player.x === x && world.player.y === y) return false;
  if (creatureAt(world, x, y)) return false;
  return true;
}

function die(world) {
  world.phase = 'dead';
  world.hp = 0;
  world.log.push(`You died — ${world.cause}.`);
}

function finishTurn(world) {
  world.turns += 1;
  world.stats.regionsVisited.add(regionOf(world.player.x, world.player.y));
  moveCreatures(world);
  coldTick(world);
}

/** What stepping onto the tile under the player does: pickups, clues, quest. */
function arrive(world) {
  const { x, y } = world.player;
  const ch = world.grid[y][x];
  const k = key(x, y);
  const item = world.items.get(k);
  if (item) {
    world.items.delete(k);
    if (item.kind === 'gear') {
      world.gear.add(item.id);
      world.stats.gearFound += 1;
      world.log.push(`Picked up ${GEAR[item.id].name} — opens ${GEAR[item.id].opens}.`);
    } else if (item.kind === 'ration') {
      world.rations += 1;
      world.log.push('Picked up a ration. (+1 ration)');
    }
  }
  if (ch === TILE.ROCKFALL && world.gear.has('pickaxe')) {
    world.grid[y][x] = TILE.SNOW;
    world.log.push('You clear the rockfall with your pickaxe.');
  }
  if (ch === TILE.SIGN && !world.clueFound) {
    world.clueFound = true;
    world.clue = world.quest.clueText;
    world.log.push(`Signpost: "${world.clue}"`);
  }
  if (ch === TILE.CAIRN) {
    const wrong = REGION_NAMES[(world.quest.region + 3) % 9];
    world.log.push(`Old cairn: "They say it lies in ${wrong}." (A cairn can lie.)`);
  }
  if (ch === TILE.RELIC && world.quest.kind === 'relic' && !world.quest.done) {
    world.quest.done = true;
    world.grid[y][x] = TILE.SNOW;
    world.log.push(QUESTS.relic.done);
    completeQuest(world);
  }
  if (ch === TILE.SHRINE && world.quest.kind === 'curse' && !world.quest.done) {
    world.quest.done = true;
    world.log.push(QUESTS.curse.done);
    completeQuest(world);
  }
  if (ch === TILE.HOME && world.phase === 'return') {
    world.phase = 'won';
    world.log.push('You are home. The pass is yours.');
  }
}

/** The quest is done: the pass changes behind you, and the way back is not the way in. */
function completeQuest(world) {
  world.phase = 'return';
  world.log.push('THE PASS HAS CHANGED — the way back is not the way in.');
  reshuffle(world);
}

function reshuffle(world) {
  const rng = world.rng;
  const changes = [];
  const mark = (x, y) => world.changed.add(key(x, y));
  // Two gates avalanche shut.
  const shut = rng.shuffle(world.gates).slice(0, 2);
  for (const gate of shut) {
    world.grid[gate.y][gate.x] = TILE.ROCKFALL;
    mark(gate.x, gate.y);
    const dir = gate.vertical ? 'east-west' : 'north-south';
    const region = REGION_NAMES[gate.regions[0]];
    changes.push(`An avalanche sealed the ${dir} gate by ${region}.`);
  }
  // Black ice spreads in two regions.
  for (const region of rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8]).slice(0, 2)) {
    const rect = regionRect(region);
    const px = rng.range(rect.x0 + 2, rect.x1 - 2);
    const py = rng.range(rect.y0 + 1, rect.y1 - 1);
    let placed = 0;
    for (let i = 0; i < 12 && placed < 4; i += 1) {
      const nx = px + rng.range(-2, 2);
      const ny = py + rng.range(-1, 1);
      if (world.grid[ny]?.[nx] === TILE.SNOW) {
        world.grid[ny][nx] = TILE.ICE;
        mark(nx, ny);
        placed += 1;
      }
    }
    changes.push(`Black ice spread across ${REGION_NAMES[region]}.`);
  }
  // One new gap opens in a wall: a shortcut that was not there before.
  const wallSpots = [];
  for (const wx of [19, 38]) {
    for (let y = 1; y < MAP_H - 1; y += 1) if (world.grid[y][wx] === TILE.WALL) wallSpots.push({ x: wx, y });
  }
  for (const wy of [9, 18]) {
    for (let x = 1; x < MAP_W - 1; x += 1) if (world.grid[wy][x] === TILE.WALL) wallSpots.push({ x, y: wy });
  }
  const gap = rng.pick(wallSpots);
  world.grid[gap.y][gap.x] = TILE.GATE;
  mark(gap.x, gap.y);
  changes.push(`A new gap opened in the wall by ${REGION_NAMES[regionOf(gap.x, gap.y)]}.`);
  // One campfire goes out, one fresh fire catches elsewhere. The fire that goes
  // out is the one farthest from you — never the fire on your way home, or the
  // changed pass would strand the return journey.
  if (world.fires.length > 0) {
    let out = world.fires[0];
    let outDist = -1;
    for (const fire of world.fires) {
      const d = Math.abs(fire.x - world.player.x) + Math.abs(fire.y - world.player.y);
      if (d > outDist) {
        outDist = d;
        out = fire;
      }
    }
    world.grid[out.y][out.x] = TILE.SNOW;
    mark(out.x, out.y);
    world.fires = world.fires.filter((f) => f !== out);
    changes.push(`The campfire in ${REGION_NAMES[regionOf(out.x, out.y)]} has gone out.`);
  }
  const fireRegion = rng.int(9);
  const at = freeTileIn(rng, world, fireRegion, new Set());
  if (at) {
    world.grid[at.y][at.x] = TILE.FIRE;
    world.fires.push(at);
    mark(at.x, at.y);
    changes.push(`A fresh campfire burns in ${REGION_NAMES[fireRegion]}.`);
  }
  // New creatures move into the changed pass.
  let nextId = 100 + world.creatures.length;
  for (const kind of ['wolf', 'crow']) {
    const region = rng.int(9);
    const spot = freeTileIn(rng, world, region, new Set());
    if (spot) world.creatures.push({ id: nextId, kind, x: spot.x, y: spot.y });
    nextId += 1;
  }
  changes.push('Something new is moving in the pass.');
  world.returnChanges = changes;
  for (const line of changes) world.log.push(line);
  // Safety net: home must still be reachable from where you stand, with the gear
  // you actually carry. Carve only when no way exists at all: walk from home back
  // toward you, opening snow, until the way home joins ground you can walk.
  const seenNow = reachableWithGear(world, world.player.x, world.player.y);
  if (!seenNow.has(key(world.home.x, world.home.y))) {
    const protectedTiles = new Set([key(world.home.x, world.home.y)]);
    carveGearless(world, world.player.x, world.player.y, world.home.x, world.home.y, protectedTiles);
    world.log.push('You force a way through the changed pass.');
  }
}

/** Move the player one tile: a full turn, unless it bumps a creature or a wall. */
export function move(world, dx, dy) {
  if (world.phase === 'dead' || world.phase === 'won' || world.encounter) return false;
  const nx = world.player.x + dx;
  const ny = world.player.y + dy;
  const creature = creatureAt(world, nx, ny);
  if (creature) {
    openEncounter(world, creature);
    return true;
  }
  const ok = canEnterNow(world, nx, ny);
  if (!ok.ok) {
    world.log.push(ok.why);
    return false;
  }
  world.player.x = nx;
  world.player.y = ny;
  arrive(world);
  if (world.phase !== 'won') finishTurn(world);
  return true;
}

/** Stand still for a turn: rest by a fire, wait out the cold. */
export function wait(world) {
  if (world.phase === 'dead' || world.phase === 'won' || world.encounter) return false;
  finishTurn(world);
  return true;
}

/** Eat a ration: warmth and a little health, at the cost of a turn. */
export function eatRation(world) {
  if (world.phase === 'dead' || world.phase === 'won' || world.encounter) return false;
  if (world.rations <= 0) {
    world.log.push('No rations left.');
    return false;
  }
  world.rations -= 1;
  world.stats.rationsEaten += 1;
  world.warmth = Math.min(MAX_WARMTH, world.warmth + 8);
  world.hp = Math.min(MAX_HP, world.hp + 2);
  world.log.push('You eat a ration. (+8 warmth, +2 HP)');
  finishTurn(world);
  return true;
}

function openEncounter(world, creature) {
  const def = ENCOUNTERS[creature.kind];
  world.encounter = {
    kind: creature.kind,
    creatureId: creature.id,
    fromX: world.player.x,
    fromY: world.player.y,
    name: def.name,
    flavor: def.flavor,
    options: def.options,
  };
  world.stats.encounters += 1;
  world.log.push(`${def.name} — choose: 1, 2 or 3.`);
}

/** Resolve the open encounter with option `index` (0-based). Costs are printed, not hidden. */
export function resolveEncounter(world, index) {
  const enc = world.encounter;
  if (!enc) return false;
  const option = enc.options[index];
  if (!option) return false;
  if (option.needsGear && !world.gear.has(option.needsGear)) return false;
  if (option.needsRation && world.rations < 1) return false;
  const creature = world.creatures.find((c) => c.id === enc.creatureId);
  world.hp -= option.hp;
  world.warmth = Math.max(0, world.warmth - option.warmth);
  world.rations -= option.rations;
  if (option.rations < 0) world.log.push(`You take its cache. (+${-option.rations} rations)`);
  if (option.revealGear) {
    let best = null;
    let bestDist = Infinity;
    for (const [k, item] of world.items) {
      if (item.kind !== 'gear') continue;
      const [x, y] = k.split(',').map(Number);
      const d = Math.abs(x - world.player.x) + Math.abs(y - world.player.y);
      if (d < bestDist) {
        bestDist = d;
        best = { x, y };
      }
    }
    world.revealedGear = best;
    if (best) world.log.push(`The crows wheel toward ${REGION_NAMES[regionOf(best.x, best.y)]} — gear glints there.`);
  }
  const stays = option.stays;
  if (creature && !stays) {
    world.creatures = world.creatures.filter((c) => c.id !== enc.creatureId);
    world.stats.driven += 1;
  }
  if (creature && stays) {
    // Slip past / run: the player moves off the line of the creature.
    const dx = Math.sign(creature.x - enc.fromX);
    const dy = Math.sign(creature.y - enc.fromY);
    if (enc.kind === 'wolf') {
      const bx = creature.x + dx;
      const by = creature.y + dy;
      if (canEnterNow(world, bx, by).ok && !creatureAt(world, bx, by)) {
        world.player.x = bx;
        world.player.y = by;
        world.log.push('You slip past the wolves.');
      } else {
        world.log.push('No way past — you hold your ground, colder.');
      }
    } else {
      // Retreat two tiles back toward where you came from.
      let moved = 0;
      for (let step = 0; step < 2; step += 1) {
        const bx = world.player.x - dx;
        const by = world.player.y - dy;
        if (canEnterNow(world, bx, by).ok && !creatureAt(world, bx, by)) {
          world.player.x = bx;
          world.player.y = by;
          moved += 1;
        } else break;
      }
      world.log.push(moved > 0 ? 'You fall back.' : 'Nowhere to run — you hold your ground.');
    }
  }
  world.encounter = null;
  if (option.quest && world.quest.kind === 'beast' && !world.quest.done) {
    world.quest.done = true;
    world.log.push(QUESTS.beast.done);
    completeQuest(world);
  }
  if (option.hp > 0) {
    world.cause = enc.kind === 'beast' ? 'slain by the Pale Beast'
      : enc.kind === 'wolf' ? 'torn by wolves'
      : enc.kind === 'wraith' ? 'struck down by the wraith'
      : 'crushed by the troll';
  }
  if (world.hp <= 0 && world.phase !== 'dead') die(world);
  if (world.phase !== 'dead' && world.phase !== 'won') {
    arrive(world);
    finishTurn(world);
  }
  return true;
}

/**
 * Shortest path from (sx, sy) to (tx, ty) over tiles the player can enter with their
 * current gear. A creature on a tile is a toll, not a wall: stepping on one costs
 * a little extra (an encounter to resolve), so the path goes around creatures
 * when the detour is short and through them only when it must.
 * Returns an array of {x, y} steps (not including the start), or null.
 */
export function findPath(world, sx, sy, tx, ty, throughCreatures = false) {
  const start = key(sx, sy);
  const goal = key(tx, ty);
  const cost = new Map([[start, 0]]);
  const prev = new Map([[start, null]]);
  const open = [[0, sx, sy]];
  while (open.length > 0) {
    let best = 0;
    for (let i = 1; i < open.length; i += 1) if (open[i][0] < open[best][0]) best = i;
    const [c, x, y] = open.splice(best, 1)[0];
    if (c > (cost.get(key(x, y)) ?? Infinity)) continue;
    if (key(x, y) === goal) {
      const path = [];
      let cur = goal;
      while (cur !== start) {
        const [cx, cy] = cur.split(',').map(Number);
        path.unshift({ x: cx, y: cy });
        cur = prev.get(cur);
      }
      return path;
    }
    for (const [dx, dy] of DIRS) {
      const nx = x + dx;
      const ny = y + dy;
      const k = key(nx, ny);
      if (!canEnterNow(world, nx, ny).ok) continue;
      const stepCost = 1 + (creatureAt(world, nx, ny) ? 4 : 0);
      const nc = c + stepCost;
      if (nc < (cost.get(k) ?? Infinity)) {
        cost.set(k, nc);
        prev.set(k, key(x, y));
        open.push([nc, nx, ny]);
      }
    }
  }
  return null;
}
