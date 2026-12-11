// Autopilot: plays the real game forward from a fresh world, one turn at a time,
// so the screenshot scenes are what a short game really looks like. It commits to
// a route once planned, and it thinks like a player who can see the whole map:
// a goal is worth walking to only when the legs fit the budget — warmth plus the
// rations carried plus a little HP — counting the way back to a fire after the
// goal, not just the way out. When the legs do not fit it stages through a fire
// nearer the goal, or goes for a ration first; and it eats mid-route when the
// cold bites, the way a player tops up on a long crossing. Encounters resolve by
// cheapest cost: HP, then rations, then warmth.
import { MAX_WARMTH, QUESTS, TILE } from './config.js';
import { creatureAt, eatRation, findPath, move, resolveEncounter, wait } from './world.js';

/** The cheapest encounter option: HP costs most, then rations, then warmth.
 * An option that leaves the creature standing costs far more than its printed
 * price — the same creature will bar the way again on the next step, so the
 * stays penalty is a whole second encounter. A quest option (driving out the
 * beast, breaking the curse) is always preferred over walking away from the
 * quest itself. Lethal options are never affordable: every encounter has a
 * zero-HP way out, so there is no reason to die on a wolf. Among affordable
 * options, prefer ones that leave at least 2 HP and some warmth — an option
 * that leaves 1 HP is one cold tick from death. */
function bestOption(world, encounter) {
  const options = encounter.options.map((o, i) => ({ o, i }));
  const affordable = (list) => list.filter(({ o }) =>
    (!o.needsGear || world.gear.has(o.needsGear)) &&
    (!o.needsRation || world.rations >= 1) &&
    world.hp > o.hp);
  const alive = (list) => list.filter(({ o }) =>
    world.hp - o.hp >= 2 && world.warmth - o.warmth > 0);
  const quest = options.filter(({ o }) => o.quest);
  let pool = options;
  if (quest.length > 0) {
    const q = alive(affordable(quest));
    if (q.length > 0) pool = q;
    else if (affordable(quest).length > 0) pool = affordable(quest);
  }
  let cands = alive(affordable(pool));
  if (cands.length === 0) cands = affordable(pool);
  if (cands.length === 0) cands = pool;
  let best = -1;
  let bestScore = Infinity;
  for (const { o, i } of cands) {
    const score = o.hp * 3 + o.rations * 2 + o.warmth + (o.stays ? 6 : 0);
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}

/** The true warmth price of walking `path`: one per step, plus one more for
 * every deep-snow tile crossed without snowshoes (deep snow chills twice as
 * fast — the planner that counts steps calls a 50-step leg through the drifts
 * affordable and freezes on it), plus three for a creature tile (the encounter
 * costs a turn and usually a ration or HP — a ration is seven warmth, so a
 * creature is never a one-warmth toll). The step count is not the price; this is. */
function routeCost(world, path) {
  if (!path) return Infinity;
  let cost = 0;
  for (const step of path) {
    cost += 1;
    if (world.grid[step.y][step.x] === TILE.DEEP && !world.gear.has('snowshoes')) cost += 1;
    if (creatureAt(world, step.x, step.y)) cost += 3;
  }
  return cost;
}

/** Nearest campfire to (x, y), with its path; null when none is reachable. */
function nearestFireFrom(world, x, y) {
  let best = null;
  for (const fire of world.fires) {
    const path = findPath(world, x, y, fire.x, fire.y);
    if (path) {
      const cost = routeCost(world, path);
      if (!best || cost < best.cost) best = { fire, path, cost };
    }
  }
  return best;
}

export function createAutopilot(world) {
  let seekEncounter = false;
  /** The committed route: goal key + remaining steps. Re-planned only when blocked. */
  let plan = null;

  /** Nearest item of `kind` with a path to it, as a goal; null when none is reachable. */
  function nearestItem(kind) {
    let best = null;
    for (const [k, item] of world.items) {
      if (item.kind !== kind) continue;
      const [x, y] = k.split(',').map(Number);
      const path = findPath(world, world.player.x, world.player.y, x, y);
      if (path && (!best || routeCost(world, path) < best.len)) best = { x, y, creature: false, len: routeCost(world, path) };
    }
    return best;
  }

  /** Candidate objectives, best first. The quest comes before optional gear: once
   * the seed's one quest is reachable with the gear carried, the run goes for it
   * instead of wandering the map for tools it may never need. Gear is collected
   * only when it is the quest's own key, or when it unblocks the way there.
   * Cold overrides everything: below 12 warmth the only goal is the nearest fire.
   * (One-way trips for a ration while freezing are how a run walks into a cold
   * pocket and dies there; the fire comes first, the ration after.)
   * Rations are fuel, not snacks: when the pack holds 2 or fewer, the nearest
   * ration jumps the queue — a long quest leg is paid for in rations, and a run
   * that eats its last one on a detour never comes home. Optional gear is only
   * worth a detour when the way there and on to the quest is barely longer than
   * the direct quest leg; a tool on the far side of the map (a ward-charm for a
   * beast quest) is a walk into the cold for nothing. */
  function pickGoals() {
    const goals = [];
    if (world.warmth < 12) {
      const fire = nearestFireFrom(world, world.player.x, world.player.y);
      if (fire && fire.path.length > 0) return [{ x: fire.fire.x, y: fire.fire.y, creature: false, fire: true }];
    }
    if (world.phase === 'outbound') {
      if (!world.clueFound) goals.push({ x: world.sign.x, y: world.sign.y, creature: false });
      if (world.rations <= 2) {
        const ration = nearestItem('ration');
        if (ration) goals.push(ration);
      }
      if (seekEncounter && world.clueFound && world.gear.size >= 1) {
        let best = null;
        for (const c of world.creatures) {
          const path = findPath(world, world.player.x, world.player.y, c.x, c.y, true);
          if (path && (!best || routeCost(world, path) < best.len)) best = { x: c.x, y: c.y, creature: true, len: routeCost(world, path) };
        }
        if (best) goals.push(best);
      }
      const questGear = QUESTS[world.quest.kind].needsGear;
      if (questGear && !world.gear.has(questGear)) {
        for (const [k, item] of world.items) {
          if (item.kind === 'gear' && item.id === questGear) {
            const [x, y] = k.split(',').map(Number);
            goals.push({ x, y, creature: false });
          }
        }
      }
      // The quest itself, when the carried gear already opens the way.
      const questPath = findPath(world, world.player.x, world.player.y,
        world.quest.target.x, world.quest.target.y, world.quest.kind === 'beast');
      if (questPath) goals.push({ x: world.quest.target.x, y: world.quest.target.y, creature: world.quest.kind === 'beast' });
      // Otherwise the nearest tool: one of them opens the way. A tool is only
      // worth the walk when it does not stretch the quest leg by much — a
      // detour that costs more warmth than it saves is how runs freeze. When
      // the quest is unreachable with the gear carried, the nearest tool is
      // the best guess at the key: it is usually the one the mountain put in
      // the way.
      const gearSpots = [];
      for (const [k, item] of world.items) {
        if (item.kind !== 'gear') continue;
        const [x, y] = k.split(',').map(Number);
        const path = findPath(world, world.player.x, world.player.y, x, y);
        if (!path) continue;
        if (questPath) {
          const onward = findPath(world, x, y, world.quest.target.x, world.quest.target.y, world.quest.kind === 'beast');
          if (!onward || routeCost(world, path) + routeCost(world, onward) > routeCost(world, questPath) + 12) continue;
        }
        gearSpots.push({ x, y, len: routeCost(world, path) });
      }
      gearSpots.sort((a, b) => a.len - b.len);
      for (const g of gearSpots) goals.push({ x: g.x, y: g.y, creature: false });
      const rationSpots = [];
      for (const [k, item] of world.items) {
        if (item.kind !== 'ration') continue;
        const [x, y] = k.split(',').map(Number);
        const path = findPath(world, world.player.x, world.player.y, x, y);
        if (path) rationSpots.push({ x, y, len: routeCost(world, path) });
      }
      rationSpots.sort((a, b) => a.len - b.len);
      for (const r of rationSpots) goals.push({ x: r.x, y: r.y, creature: false });
      if (!questPath) goals.push({ x: world.quest.target.x, y: world.quest.target.y, creature: world.quest.kind === 'beast' });
    } else if (world.phase === 'return') {
      goals.push({ x: world.home.x, y: world.home.y, creature: false });
    }
    return goals;
  }

  /**
   * A fire to stage through on the way to `goal`: in warmth range, and genuinely
   * nearer the goal by the walked path — Manhattan distance lies when the route
   * detours around a wall or an ice field, and a "nearer" fire behind you is a loop.
   * Compared in warmth, not steps: a short-looking leg through deep snow is dear.
   */
  function stagingFire(goal, goalPath) {
    const goalCost = routeCost(world, goalPath);
    let staging = null;
    for (const fire of world.fires) {
      const toFire = findPath(world, world.player.x, world.player.y, fire.x, fire.y);
      if (!toFire || routeCost(world, toFire) > world.warmth) continue;
      const fromFire = findPath(world, fire.x, fire.y, goal.x, goal.y, goal.creature);
      if (!fromFire || routeCost(world, fromFire) >= goalCost) continue;
      if (!staging || routeCost(world, fromFire) < staging.fromFire) staging = { fire, path: toFire, fromFire: routeCost(world, fromFire) };
    }
    return staging;
  }

  /** Choose a plan: the first goal whose legs fit the budget, else a staging fire. */
  function makePlan() {
    // The budget counts only HP above a 4-HP reserve: a run at 2 HP cannot
    // spend cold the way a healthy run can. A ration is worth 7 warmth on the
    // road: +8 from eating, minus the cold tick of the turn it takes to eat.
    const hpBuffer = Math.max(0, world.hp - 4);
    const budget = world.warmth + 7 * world.rations + hpBuffer;
    const goals = pickGoals();
    for (const goal of goals) {
      if (goal.x === world.player.x && goal.y === world.player.y) continue;
      const path = findPath(world, world.player.x, world.player.y, goal.x, goal.y, goal.creature);
      if (!path || path.length === 0) continue;
      const back = nearestFireFrom(world, goal.x, goal.y);
      const legs = routeCost(world, path) + (back ? back.cost : 999);
      // A direct leg needs a reserve: encounters and detours are not in the
      // price, and a leg that spends the whole budget freezes two steps from
      // the next fire. With no reserve left, stage through a fire first — a
      // fire nearer the goal is always progress, and the direct leg is still
      // there when the staging runs out.
      if (legs <= budget - 12) {
        return { goal: `${goal.x},${goal.y}`, path, fire: false, creature: goal.creature };
      }
      const staging = stagingFire(goal, path);
      if (staging) {
        return { goal: `fire:${staging.fire.x},${staging.fire.y}`, path: staging.path, fire: true };
      }
      if (legs <= budget) {
        return { goal: `${goal.x},${goal.y}`, path, fire: false, creature: goal.creature };
      }
      // A ration is the one goal worth a one-way trip for: it grows the budget.
      const item = world.items.get(`${goal.x},${goal.y}`);
      if (item && item.kind === 'ration' && routeCost(world, path) <= world.warmth + hpBuffer) {
        return { goal: `${goal.x},${goal.y}`, path, fire: false, creature: goal.creature };
      }
    }
    // Nothing fits: retreat to the nearest fire and warm up, unless already warm.
    const fire = nearestFireFrom(world, world.player.x, world.player.y);
    if (fire && fire.path.length > 0) {
      return { goal: `fire:${fire.fire.x},${fire.fire.y}`, path: fire.path, fire: true };
    }
    // Warm, fed, and nowhere to retreat to: take the SHORTEST goal, not the
    // first — the first is usually the quest, and starting a leg longer than
    // the budget from here is how a run walks into the cold and never comes
    // back. A short leg to a tool or a ration is progress; the quest waits
    // until the legs fit it.
    let shortest = null;
    for (const goal of goals) {
      const path = findPath(world, world.player.x, world.player.y, goal.x, goal.y, goal.creature);
      if (path && path.length > 0 && (!shortest || routeCost(world, path) < shortest.cost)) {
        shortest = { goal: `${goal.x},${goal.y}`, path, fire: false, creature: goal.creature, cost: routeCost(world, path) };
      }
    }
    if (shortest) return shortest;
    return null;
  }

  return {
    /** After the clue and one piece of gear, hunt a creature: the cover scene. */
    seekEncounter() {
      seekEncounter = true;
    },

    /** One turn. Returns false when the run is over. */
    step() {
      if (world.phase === 'dead' || world.phase === 'won') return false;
      if (world.encounter) {
        // The committed route survives the encounter: the player is still
        // heading for the same goal, and re-planning from scratch after every
        // wolf is how a crossing turns into a retreat to the fire behind you.
        const i = bestOption(world, world.encounter);
        resolveEncounter(world, i >= 0 ? i : 0);
        return true;
      }
      // Rest by a fire until fully warm again — free warmth, never a ration.
      // Warming to full, not to 24: six warmth is a whole extra leg's margin,
      // and turns are free.
      const onFire = world.grid[world.player.y][world.player.x] === '*';
      if (onFire && world.warmth < MAX_WARMTH) {
        plan = null;
        wait(world);
        return true;
      }
      // Freezing on a long crossing: eat, unless a fire is a step or two away.
      // The last ration is a reserve for the long leg home: never eat it while
      // a fire is still in walking reach — walk to the fire instead. At 2
      // warmth or less the cold is already biting, so eat whatever is left.
      if (world.warmth <= 6 && world.rations > 0) {
        const fire = nearestFireFrom(world, world.player.x, world.player.y);
        const fireDist = fire ? fire.cost : Infinity;
        if (fireDist > 2 && (world.warmth <= 2 || fireDist > world.warmth || world.rations > 1)) {
          eatRation(world);
          return true;
        }
      }
      // A fire beside the road is worth a step: never walk past warmth while
      // cold. (A route can pass adjacent to a fire without stepping on it, and
      // the rest rule only warms a player standing on one.)
      if (world.warmth < 20) {
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = world.player.x + dx;
          const ny = world.player.y + dy;
          if (world.grid[ny]?.[nx] === '*' && !world.creatures.some((c) => c.x === nx && c.y === ny)) {
            plan = null;
            move(world, dx, dy);
            return true;
          }
        }
      }
      if (!plan) plan = makePlan();
      if (!plan) {
        wait(world);
        return true;
      }
      // Drop the steps already walked (an encounter can shove the player
      // forward along the route), then check the next step is still adjacent.
      while (plan.path.length > 0 && plan.path[0].x === world.player.x && plan.path[0].y === world.player.y) {
        plan.path = plan.path.slice(1);
      }
      const next = plan.path[0];
      if (!next) {
        plan = null;
        wait(world);
        return true;
      }
      // An encounter can shove the player off the planned route (slip past,
      // retreat): a next step that is no longer adjacent means re-plan.
      if (Math.abs(next.x - world.player.x) + Math.abs(next.y - world.player.y) !== 1) {
        plan = null;
        wait(world);
        return true;
      }
      const before = world.turns;
      const moved = move(world, next.x - world.player.x, next.y - world.player.y);
      if (moved && world.turns > before) {
        plan.path = plan.path.slice(1);
        if (plan.path.length === 0) plan = null;
      } else if (!moved && !world.encounter) {
        // The route closed behind us (a creature wandered in): re-plan.
        plan = null;
        wait(world);
      }
      return true;
    },

    /**
     * Play until `stop(world)` is true, at most `max` turns. Returns true if it
     * stopped. Also stops if the turns stop advancing (a stuck route), so a bad
     * plan fails loudly instead of spinning.
     */
    runUntil(stop, max) {
      let lastTurns = world.turns;
      let stuck = 0;
      for (let i = 0; i < max; i += 1) {
        if (stop(world)) return true;
        if (!this.step()) return stop(world);
        if (world.turns === lastTurns) {
          stuck += 1;
          if (stuck >= 25) return stop(world);
        } else {
          stuck = 0;
          lastTurns = world.turns;
        }
      }
      return stop(world);
    },
  };
}
