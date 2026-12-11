// Game data for When the Mountain Calls: every number, name and price the
// other modules read. Nothing here decides anything at runtime; the tables
// below are the whole game on paper, and the three helpers at the bottom
// answer the only questions the world asks about them: which region a tile
// sits in, where a region sits, and what gear a hazard demands.
//
// The tables are written as rows so the shape of the data stays visible.
// Each row carries one entry plus its fields in a fixed order, and a short
// builder turns the rows into the objects the world, renderer and autopilot
// import. The values are the game; the rows are only how they are stored.

export const MAP_W = 58, MAP_H = 28;
export const MAX_HP = 10, MAX_WARMTH = 30;
export const REGIONS_X = 3, REGIONS_Y = 3;
export const REGION_W = 18, REGION_H = 8;

// --- tiles ---------------------------------------------------------------

// Rows are [name, glyph]. The map is drawn with these letters, and the
// renderer colours them through TILE_COLORS below.
const TILE_ROWS = [
  ["WALL", "#"],
  ["SNOW", "."],
  ["DEEP", ","],
  ["ICE", "~"],
  ["ROCKFALL", "="],
  ["CLIFF", "|"],
  ["CREVASSE", "D"],
  ["PINE", "T"],
  ["PEAK", "^"],
  ["GATE", "+"],
  ["FIRE", "*"],
  ["HOME", "H"],
  ["SIGN", "!"],
  ["CAIRN", "?"],
  ["RELIC", "R"],
  ["SHRINE", "S"],
];

export const TILE = Object.fromEntries(TILE_ROWS);

// Glyph -> display colour for every map cell. The keys cover map tiles plus
// the moving pieces: the player (@), creatures (o W t v B), gear letters,
// and % for the quest marker.
const COLOR_ROWS = [
  ["#", "#5b6b7f"],
  [".", "#c8d6e5"],
  [",", "#8fb3d9"],
  ["~", "#7fe3f0"],
  ["=", "#b08954"],
  ["|", "#d9a05b"],
  ["D", "#4a6fa5"],
  ["T", "#4caf7d"],
  ["^", "#e8eef5"],
  ["+", "#ffd166"],
  ["*", "#ff9f43"],
  ["H", "#ffd166"],
  ["!", "#ffd166"],
  ["?", "#9aa7b8"],
  ["R", "#ffd700"],
  ["S", "#c77dff"],
  ["c", "#5eead4"],
  ["l", "#fde68a"],
  ["r", "#fda4af"],
  ["s", "#a5b4fc"],
  ["p", "#fca5a5"],
  ["f", "#fb923c"],
  ["w", "#e9d5ff"],
  ["%", "#fbbf24"],
  ["o", "#d1d5db"],
  ["W", "#a5f3fc"],
  ["t", "#d6a679"],
  ["v", "#94a3b8"],
  ["B", "#f8fafc"],
  ["@", "#fde047"],
];

export const TILE_COLORS = Object.fromEntries(COLOR_ROWS);

// Region names in region order: 0-2 across the top row, 3-5 the middle,
// 6-8 the bottom.
export const REGION_NAMES = "Pine Gate|Frozen Creek|Howling Ridge|Old Shrine|Whiteout Field|Avalanche Scar|Stone Shepherds|The Beast's Hollow|Summit Shrine".split("|");

// --- gear ----------------------------------------------------------------
// Rows are [id, glyph, display name, what it opens]. The id is the key the
// world keeps in the player's gear set; the glyph is the map letter for the
// pickup. Gear gates hazards: without the right piece the tile cannot be
// entered at all, which is what makes the route and the pickup order a
// decision instead of a walk.
const GEAR_ROWS = [
  ["crampons", "c", "Crampons", "ice sheets (~) — cross without slipping"],
  ["lantern", "l", "Lantern", "dark crevasses (D) — see in the dark"],
  ["rope", "r", "Rope", "cliffs (|) — climb down safely"],
  ["snowshoes", "s", "Snowshoes", "deep snow (,) — no extra cold"],
  ["pickaxe", "p", "Pickaxe", "rockfalls (=) — clear them as you pass"],
  ["firebrand", "f", "Firebrand", "the Pale Beast — drive it out unharmed"],
  ["wardcharm", "w", "Ward-charm", "the cursed shrine — break the White Curse"],
];

export const GEAR = Object.fromEntries(
  GEAR_ROWS.map(([id, glyph, name, opens]) => [id, { glyph, name, opens }]),
);

// --- quests --------------------------------------------------------------
// Rows are [id, name, short label, target glyph, target name, gear the
// quest needs (or null), line shown when it is done]. One quest is drawn
// per seed; the true clue on the region-1 signpost names its target.
const QUEST_ROWS = [
  ["relic", "Recover the Sunward Bell", "Relic", "R", "the Sunward Bell", null, "You lift the Sunward Bell. Its ring is warm as summer."],
  ["curse", "Break the White Curse", "Curse", "S", "the cursed shrine", "wardcharm", "The ward-charm burns white. The curse breaks like thin ice."],
  ["beast", "Drive Out the Pale Beast", "Beast", "B", "the Pale Beast", "firebrand", "The firebrand flares. The Pale Beast turns and is gone."],
];

// The true clue the region-1 signpost gives: a fixed phrase per quest plus
// the target's region, name and number. The signpost is the one source of
// truth in the game, so the line always names the region outright.
const CLUE_LINES = {
  relic: (name, number) => `The Sunward Bell rings from the high places: ${name}, region ${number}.`,
  curse: (name, number) => `The curse holds the shrine past the stone shepherds: ${name}, region ${number}.`,
  beast: (name, number) => `The Pale Beast dens in the cold dark: ${name}, region ${number}.`,
};

export const QUESTS = Object.fromEntries(
  QUEST_ROWS.map(([id, name, short, targetGlyph, targetName, needsGear, done]) => [
    id,
    { name, short, targetGlyph, targetName, needsGear, done, clue: CLUE_LINES[id] },
  ]),
);

// --- encounters ----------------------------------------------------------
// Rows are [id, panel title, map glyph, flavour line, options]. Each option
// is [key, label, detail, hp cost, warmth cost, ration cost, stays on the
// map, extras]. Extras is a "+"-joined list: "ration" (the option needs a
// ration in the pack), "gear:<id>" (the option needs that gear),
// "reveal" (the option shows the nearest gear), "quest" (the option
// finishes the quest). Costs are what the option takes; a negative ration
// cost means the option GAINS rations, like the troll's cache.
function buildOptions(rows) {
  return rows.map(([key, label, detail, hp, warmth, rations, stays, extras]) => {
    const option = { key, label, detail, hp, warmth, rations, stays };
    for (const tag of (extras || "").split("+")) {
      if (tag === "ration") option.needsRation = true;
      else if (tag === "reveal") option.revealGear = true;
      else if (tag === "quest") option.quest = true;
      else if (tag.startsWith("gear:")) option.needsGear = tag.slice(5);
    }
    return option;
  });
}

const ENCOUNTER_ROWS = [
  ["wolf", "A wolf pack bars the way", "o", "Three grey wolves, ribs showing, hungry as the wind.", [
    ["1", "FIGHT with your blade", "lose 2 HP — the wolves scatter", 2, 0, 0, false, ""],
    ["2", "THROW a ration", "lose 1 ration — the wolves eat and leave", 0, 0, 1, false, "ration"],
    ["3", "SLIP PAST through the pines", "lose 3 warmth — the wolves stay", 0, 3, 0, true, ""],
  ]],
  ["wraith", "An ice wraith rises from the snow", "W", "Cold with a face. It does not blink.", [
    ["1", "RAISE the firebrand", "no harm — the wraith burns away", 0, 0, 0, false, "gear:firebrand"],
    ["2", "STAND YOUR GROUND", "lose 3 HP — the wraith fades", 3, 0, 0, false, ""],
    ["3", "RUN back the way you came", "lose 4 warmth — the wraith stays", 0, 4, 0, true, ""],
  ]],
  ["troll", "A rock troll blocks the pass", "t", "It is mostly boulder, and it is in no hurry.", [
    ["1", "OFFER a ration", "lose 1 ration — it lets you pass", 0, 0, 1, false, "ration"],
    ["2", "CLIMB OVER with your rope", "no harm — over its shoulder", 0, 0, 0, false, "gear:rope"],
    ["3", "FIGHT it", "lose 4 HP — but you find its cache: +2 rations", 4, 0, -2, false, ""],
  ]],
  ["crow", "A crow flock wheels overhead", "v", "Black wings, bright eyes. They want something.", [
    ["1", "SHOO them off", "lose 1 warmth — they peck as they go", 0, 1, 0, false, ""],
    ["2", "FEED them a ration", "lose 1 ration — they show you the nearest gear", 0, 0, 1, false, "ration+reveal"],
    ["3", "WAIT them out", "lose 2 warmth — they grow bored", 0, 2, 0, false, ""],
  ]],
  ["beast", "THE PALE BEAST", "B", "White fur, black eyes, and the whole mountain holding its breath.", [
    ["1", "DRIVE IT OUT with the firebrand", "no harm — the beast turns and is gone", 0, 0, 0, false, "gear:firebrand+quest"],
    ["2", "FIGHT it bare-handed", "lose 5 HP — the beast is driven out", 5, 0, 0, false, "quest"],
    ["3", "RETREAT", "lose 3 warmth — the beast stays", 0, 3, 0, true, ""],
  ]],
];

export const ENCOUNTERS = Object.fromEntries(
  ENCOUNTER_ROWS.map(([id, name, glyph, flavor, options]) => [
    id,
    { name, glyph, flavor, options: buildOptions(options) },
  ]),
);

// --- helpers -------------------------------------------------------------
// The pass is a 3x3 grid of regions with a one-tile wall border around the
// whole map and a one-tile gate column and row between neighbours. Region
// rects start at x = 1, 20, 39 and y = 1, 10, 19 (REGION_W + 1 and
// REGION_H + 1 apart), so a tile's column is how many of those starts it
// has passed, and likewise for its row.
export function regionOf(x, y) {
  const col = Math.min(REGIONS_X - 1, Math.max(0, Math.floor((x - 1) / (REGION_W + 1))));
  const row = Math.min(REGIONS_Y - 1, Math.max(0, Math.floor((y - 1) / (REGION_H + 1))));
  return row * REGIONS_X + col;
}

export function regionRect(index) {
  const x0 = 1 + (index % REGIONS_X) * (REGION_W + 1);
  const y0 = 1 + Math.floor(index / REGIONS_X) * (REGION_H + 1);
  return { x0, y0, x1: x0 + REGION_W - 1, y1: y0 + REGION_H - 1 };
}

// Which gear, if any, a hazard tile demands before it can be entered.
// Deep snow is not gated (it only costs extra cold); the quest gear
// (firebrand, ward-charm) gates creatures and shrines, not tiles.
const TERRAIN_GEAR = {
  [TILE.ICE]: "crampons",
  [TILE.ROCKFALL]: "pickaxe",
  [TILE.CLIFF]: "rope",
  [TILE.CREVASSE]: "lantern",
};

export function gearForTerrain(tile) {
  return TERRAIN_GEAR[tile] ?? null;
}
