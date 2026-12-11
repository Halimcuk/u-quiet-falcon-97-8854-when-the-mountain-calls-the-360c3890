// Scene staging for When the Mountain Calls.
//
// The screenshots and the ?shot= browser parameter both need the same
// thing: a world frozen at a telling moment. stageShot plays a fresh world
// with the autopilot until the moment arrives, then hands the world back
// with the screen the renderer should draw. The four scenes are the four
// beats of a run:
//
//   cover  — mid-play, an ordinary encounter open with its three priced
//            choices, right after the clue is read and the first gear is
//            picked up;
//   quest  — the same moment, a breath earlier: the clue is in hand and
//            the first gear is picked up, no encounter open yet;
//   return — on the way home after the quest is done, resting at a fresh
//            campfire while the pass stands changed behind;
//   end    — the run played out to its outcome, won or dead.
//
// Staging never invents a state the game cannot reach on its own. The one
// exception is the cover encounter: the autopilot walks away from the wolf
// on its way to the shrine, so the scene opens the nearest wolf encounter
// in place, exactly as a bump would build it, and logs the same line.

import { ENCOUNTERS } from "./config.js";
import { createAutopilot } from "./autopilot.js";

const MAX_STEPS = 4000;

// Drive the world with the autopilot until the check holds, or the run
// ends, or the step budget runs out. Returns the pilot for further play.
function playUntil(world, check) {
  const pilot = createAutopilot(world);
  pilot.runUntil((w) => check(w) || w.phase === "won" || w.phase === "dead", MAX_STEPS);
  return pilot;
}

// The encounter object a bump builds: the creature's kind and id, where the
// player stood, and the encounter's own name, flavour and options straight
// from the table. The renderer only reads these fields, and resolving it
// behaves exactly like resolving a bumped encounter.
function openEncounter(world, kind, creature) {
  const def = ENCOUNTERS[kind];
  world.encounter = {
    kind,
    creatureId: creature.id,
    fromX: world.player.x,
    fromY: world.player.y,
    name: def.name,
    flavor: def.flavor,
    options: def.options,
  };
  world.log.push(`${def.name} — choose: 1, 2 or 3.`);
}

function nearestCreature(world, kind) {
  let best = null;
  let bestDistance = Infinity;
  for (const creature of world.creatures) {
    if (kind !== null && creature.kind !== kind) continue;
    const distance = Math.abs(creature.x - world.player.x) + Math.abs(creature.y - world.player.y);
    if (distance < bestDistance) {
      best = creature;
      bestDistance = distance;
    }
  }
  return best;
}

// The moment the clue is read and the first gear is in hand.
function playToClueAndGear(world) {
  playUntil(world, (w) => w.clueFound && w.gear.size >= 1);
}

export function stageShot(name, world) {
  if (name === "cover") {
    playToClueAndGear(world);
    if (world.encounter === null) {
      const wolf = nearestCreature(world, "wolf") ?? nearestCreature(world, null);
      if (wolf !== null) openEncounter(world, wolf.kind, wolf);
    }
    return { screen: "play" };
  }
  if (name === "quest") {
    playToClueAndGear(world);
    return { screen: "play" };
  }
  if (name === "return") {
    const pilot = playUntil(world, (w) => w.phase === "return");
    // Rest at a campfire until the warmth has climbed twice without a step:
    // the pilot has found the fresh fire, sat down, and is warming up.
    let rests = 0;
    let guard = 0;
    while (rests < 2 && guard < 500 && world.phase !== "won" && world.phase !== "dead") {
      const x = world.player.x;
      const y = world.player.y;
      const warmth = world.warmth;
      pilot.step();
      guard += 1;
      if (world.player.x === x && world.player.y === y && world.warmth > warmth) {
        rests += 1;
      } else if (world.player.x !== x || world.player.y !== y) {
        rests = 0;
      }
    }
    return { screen: "play" };
  }
  if (name === "end") {
    playUntil(world, (w) => w.phase === "won" || w.phase === "dead");
    return { screen: "over" };
  }
  return { screen: "play" };
}
