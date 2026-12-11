// Seeded dice for When the Mountain Calls.
//
// Every mountain is drawn from one integer seed, so the dice have to be
// deterministic: the same seed must always build the same pass, the same
// creatures, the same gear. The core is a small integer mixer (a
// multiply-xor-shift step) advanced by a fixed odd constant on every draw,
// scaled into [0, 1). The helpers on top of it (int, range, pick, shuffle)
// all drink from that one stream in call order, so a run of draws is
// reproducible from the seed alone.
//
// The mixer is split into its own function on purpose: the state advance
// and the scrambling are separate ideas, and keeping them apart makes the
// stream easy to test — feed a seed, read the draws, compare them with the
// recorded ones.

const STEP = 0x6d2b79f5;
const SCALE = 4294967296;

// Scramble one 32-bit word into a fresh 32-bit word. Two multiply-xor
// rounds fold the bits over each other, then a final xor-shift spreads the
// top bits down before the unsigned result comes out.
function mixWord(value) {
  const low = Math.imul(value ^ (value >>> 15), 1 | value);
  const high = Math.imul(low ^ (low >>> 7), 61 | low);
  const folded = (low + high) ^ low;
  return (folded ^ (folded >>> 14)) >>> 0;
}

export function createRandom(seed) {
  let state = seed >>> 0;

  // One draw in [0, 1): advance the state, scramble it, scale it down.
  const next = () => {
    state = (state + STEP) | 0;
    return mixWord(state) / SCALE;
  };

  // One integer in [0, n): the draw scaled down and floored.
  const int = (n) => Math.floor(next() * n);

  // One integer in [lo, hi], both ends included.
  const range = (lo, hi) => lo + int(hi - lo + 1);

  // One element of a list, uniformly.
  const pick = (list) => list[int(list.length)];

  // Fisher-Yates, in place, from the far end back: each position swaps
  // with a uniformly drawn earlier-or-equal position, so every ordering
  // is equally likely and the stream decides the whole permutation.
  const shuffle = (list) => {
    for (let i = list.length - 1; i > 0; i -= 1) {
      const j = int(i + 1);
      const held = list[i];
      list[i] = list[j];
      list[j] = held;
    }
    return list;
  };

  return { next, int, range, pick, shuffle };
}
