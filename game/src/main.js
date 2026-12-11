// Browser entry for When the Mountain Calls.
//
// This is the only file that touches the DOM. It builds a world, hands it
// to the renderer, and turns key presses into turns. Two URL parameters
// change how it starts, and nothing else about the page does:
//
//   ?seed=N    fixes the mountain: the same seed always builds the same
//              pass, the same creatures, the same gear.
//   ?shot=NAME stages one of the four scenes instead of a fresh run
//              (cover, quest, return or end) and draws it once, so the
//              screenshots can be taken from a plain browser visit.
//
// During play the screen is "play"; once the run is won or dead it becomes
// "over" and the outcome panel takes the stage. While an encounter is open
// only its three numbered answers (and restart) do anything — the mountain
// waits for the choice before the next step.

import { createWorld, move, wait, eatRation, resolveEncounter } from "./world.js";
import { createRenderer } from "./render.js";
import { keyAction, ACTION } from "./input.js";
import { stageShot } from "./shots.js";

const params = new URLSearchParams(window.location.search);

function randomSeed() {
  return Math.floor(Math.random() * 1000000);
}

function seedFromParam() {
  const raw = params.get("seed");
  if (raw === null) return randomSeed();
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : randomSeed();
}

let world = createWorld(seedFromParam());
const renderer = createRenderer(document);

function draw() {
  const over = world.phase === "won" || world.phase === "dead";
  renderer.draw(world, over ? "over" : "play");
}

function freshRun() {
  world = createWorld(randomSeed());
  draw();
}

const shot = params.get("shot");
if (shot !== null) {
  stageShot(shot, world);
}
draw();

window.addEventListener("keydown", (event) => {
  const action = keyAction(event);
  if (action === null) return;
  event.preventDefault();
  if (action.type === ACTION.RESTART) {
    freshRun();
    return;
  }
  if (action.type === ACTION.CONFIRM) {
    if (world.phase === "won" || world.phase === "dead") freshRun();
    return;
  }
  if (world.phase === "won" || world.phase === "dead") return;
  if (world.encounter !== null) {
    if (action.type === ACTION.CHOICE) {
      resolveEncounter(world, action.index);
      draw();
    }
    return;
  }
  if (action.type === ACTION.MOVE) {
    move(world, action.dx, action.dy);
  } else if (action.type === ACTION.WAIT) {
    wait(world);
  } else if (action.type === ACTION.EAT) {
    eatRation(world);
  } else {
    return;
  }
  draw();
});
