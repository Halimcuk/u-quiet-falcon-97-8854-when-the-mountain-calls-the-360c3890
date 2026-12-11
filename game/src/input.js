// Keyboard input for When the Mountain Calls.
//
// One function turns a key event into a game action, and one table names
// the actions. The browser hands main.js a KeyboardEvent; keyAction reads
// only its .key, so it is easy to test without a browser: pass { key } and
// read the action back. Anything that is not a game key comes back as null,
// and a missing or malformed event does the same instead of throwing.
//
// The controls are the roguelike standards: arrows or WASD or HJKL to
// step, 1/2/3 to answer an open encounter, space or . to wait a turn,
// Q to eat a ration, Enter to confirm, R to start a fresh mountain.

export const ACTION = {
  MOVE: "move",
  WAIT: "wait",
  EAT: "eat",
  CHOICE: "choice",
  CONFIRM: "confirm",
  RESTART: "restart",
};

// Direction keys, all pointing the same way: arrows, WASD and HJKL. The
// table is keyed by the lowercase form; keyAction lowercases single
// characters before looking them up, so holding shift changes nothing.
const STEPS = {
  arrowup: [0, -1],
  arrowdown: [0, 1],
  arrowleft: [-1, 0],
  arrowright: [1, 0],
  w: [0, -1],
  s: [0, 1],
  a: [-1, 0],
  d: [1, 0],
  h: [-1, 0],
  j: [0, 1],
  k: [0, -1],
  l: [1, 0],
};

export function keyAction(event) {
  const raw = event?.key;
  if (typeof raw !== "string" || raw === "") return null;
  if (raw === "Enter") return { type: ACTION.CONFIRM };
  if (raw === " " || raw === ".") return { type: ACTION.WAIT };
  if (raw === "1" || raw === "2" || raw === "3") {
    return { type: ACTION.CHOICE, index: Number(raw) - 1 };
  }
  const key = raw.toLowerCase();
  if (key === "q") return { type: ACTION.EAT };
  if (key === "r") return { type: ACTION.RESTART };
  const step = STEPS[key];
  if (step !== undefined) return { type: ACTION.MOVE, dx: step[0], dy: step[1] };
  return null;
}
