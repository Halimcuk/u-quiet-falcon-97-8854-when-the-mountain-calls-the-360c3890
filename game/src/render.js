// Render: the mountain as text. The map is one <pre> of coloured spans, the HUD names
// the seed, the region, the quest, the clue and the gear, and the encounter panel prints
// every choice with its exact cost — so each screenshot reads at a glance, even shrunk.
import { ENCOUNTERS, GEAR, MAP_H, MAP_W, MAX_HP, MAX_WARMTH, QUESTS, REGION_NAMES, TILE, TILE_COLORS, regionOf } from './config.js';
import { creatureAt } from './world.js';

const key = (x, y) => `${x},${y}`;
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function hearts(hp) {
  return '♥'.repeat(hp) + '♡'.repeat(Math.max(0, MAX_HP - hp));
}

function warmthBar(warmth) {
  const filled = Math.round((warmth / MAX_WARMTH) * 10);
  return '▓'.repeat(filled) + '░'.repeat(Math.max(0, 10 - filled));
}

function gearLine(world) {
  return Object.entries(GEAR).map(([id, def]) => {
    const have = world.gear.has(id);
    return `<div class="gear ${have ? 'have' : 'miss'}"><span class="glyph" style="color:${TILE_COLORS[def.glyph]}">${def.glyph}</span> ${have ? '✓' : '·'} ${def.name}</div>`;
  }).join('');
}

function mapHtml(world) {
  const rows = [];
  for (let y = 0; y < MAP_H; y += 1) {
    let row = '';
    for (let x = 0; x < MAP_W; x += 1) {
      const isPlayer = world.player.x === x && world.player.y === y;
      const creature = creatureAt(world, x, y);
      const item = world.items.get(key(x, y));
      const ch = world.grid[y][x];
      let glyph = ch;
      let color = TILE_COLORS[ch] ?? '#c8d6e5';
      let bg = '';
      let bold = false;
      if (creature) {
        glyph = ENCOUNTERS[creature.kind].glyph;
        color = TILE_COLORS[glyph];
        bold = true;
      } else if (item) {
        glyph = item.kind === 'gear' ? GEAR[item.id].glyph : '%';
        color = TILE_COLORS[glyph];
        bold = true;
      }
      if (world.changed.has(key(x, y))) bg = 'background:rgba(255,176,32,.38);';
      if (world.revealedGear && world.revealedGear.x === x && world.revealedGear.y === y) bg = 'background:rgba(255,209,102,.55);';
      if (isPlayer) {
        glyph = '@';
        color = TILE_COLORS['@'];
        bg = 'background:#3b2f05;';
        bold = true;
      }
      row += `<span style="color:${color};${bg}${bold ? 'font-weight:700;' : ''}">${esc(glyph)}</span>`;
    }
    rows.push(row);
  }
  return rows.join('\n');
}

function encounterHtml(world) {
  const enc = world.encounter;
  if (!enc) return '';
  const options = enc.options.map((o) => {
    const blocked = (o.needsGear && !world.gear.has(o.needsGear)) || (o.needsRation && world.rations < 1);
    const need = o.needsGear ? ` — needs ${GEAR[o.needsGear].name}` : o.needsRation ? ' — needs a ration' : '';
    return `<div class="choice ${blocked ? 'blocked' : ''}"><b>[${o.key}] ${esc(o.label)}</b> — ${esc(o.detail)}${blocked ? `<span class="need">${esc(need)}</span>` : ''}</div>`;
  }).join('');
  return `<div class="encounter"><div class="enc-title">${esc(enc.name)}</div><div class="enc-flavor">${esc(enc.flavor)}</div>${options}<div class="enc-hint">Press 1, 2 or 3 — the cost is printed, not hidden.</div></div>`;
}

function logHtml(world) {
  const lines = world.log.slice(-4);
  return lines.map((l) => `<div>${esc(l)}</div>`).join('');
}

export function createRenderer(root) {
  const mapEl = root.querySelector('#map');
  const hudEl = root.querySelector('#hud');
  const bottomEl = root.querySelector('#bottom');
  const overlayEl = root.querySelector('#overlay');
  const headerEl = root.querySelector('#phase');

  function draw(world, screen) {
    const region = regionOf(world.player.x, world.player.y);
    const quest = QUESTS[world.quest.kind];
    const phase = world.phase === 'return' ? 'RETURN — the pass has changed'
      : world.phase === 'won' ? 'COMPLETE'
      : world.phase === 'dead' ? 'THE MOUNTAIN KEEPS YOU'
      : 'OUTBOUND';
    headerEl.textContent = `Seed ${world.seed} · Region ${region + 1}/9 — ${REGION_NAMES[region]} · ${phase}`;
    mapEl.innerHTML = mapHtml(world);
    hudEl.innerHTML = `
      <section><h2>Quest</h2><div class="quest">${esc(quest.name)}</div>
      <div class="sub">${world.quest.done ? 'Done — return to Pine Gate (region 1).' : `Find ${esc(quest.targetName)}.`}</div></section>
      <section><h2>Clue</h2><div class="clue">${world.clueFound ? esc(world.clue) : 'Not yet found — read the signpost at Pine Gate.'}</div></section>
      <section><h2>Gear</h2>${gearLine(world)}</section>
      <section><h2>Vitals</h2>
      <div class="vitals"><span class="hp">${hearts(world.hp)}</span> ${world.hp}/${MAX_HP} HP</div>
      <div class="vitals"><span class="warm">${warmthBar(world.warmth)}</span> ${world.warmth}/${MAX_WARMTH} warmth</div>
      <div class="vitals">Rations: ${world.rations} · Turns: ${world.turns}</div></section>
      ${world.phase === 'return' ? '<section class="changed-banner">THE PASS HAS CHANGED — the way back is not the way in. Changed ground glows amber.</section>' : ''}
      <section><h2>Log</h2><div class="log">${logHtml(world)}</div></section>`;
    bottomEl.innerHTML = world.encounter ? encounterHtml(world)
      : '<div class="hint">Arrows / WASD / HJKL move · Q eat a ration · . wait · R new mountain</div>';

    if (screen === 'title') {
      overlayEl.style.display = 'flex';
      overlayEl.innerHTML = `
        <div class="panel"><h1>WHEN THE MOUNTAIN CALLS</h1>
        <p class="tag">An ASCII roguelike in nine regions. One @. One quest. One cold mountain.</p>
        <p>Seed <b>${world.seed}</b> — your quest: <b>${esc(quest.name)}</b>.<br>
        Cross the pass, find what the seed asks for, and come home alive.<br>
        The signpost at Pine Gate tells the truth. The cairns can lie.</p>
        <p class="controls">Move: arrows / WASD / HJKL &nbsp;·&nbsp; Q eat a ration &nbsp;·&nbsp; . wait a turn<br>
        Encounters: press 1, 2 or 3 — every choice prints its cost first.<br>
        Gear opens the way: crampons, lantern, rope, snowshoes, pickaxe, firebrand, ward-charm.</p>
        <p class="press">Press Enter to begin</p></div>`;
    } else if (screen === 'over') {
      const won = world.phase === 'won';
      overlayEl.style.display = 'flex';
      overlayEl.innerHTML = `
        <div class="panel"><h1>${won ? 'THE PASS IS YOURS' : 'THE MOUNTAIN KEEPS YOU'}</h1>
        <p class="tag">${won ? esc(quest.name) + ' — done, and you came home.' : `You died — ${esc(world.cause)}.`}</p>
        <table class="stats">
        <tr><td>Quest</td><td>${esc(quest.name)}</td></tr>
        <tr><td>Turns</td><td>${world.turns}</td></tr>
        <tr><td>Regions visited</td><td>${world.stats.regionsVisited.size} of 9</td></tr>
        <tr><td>Gear found</td><td>${world.stats.gearFound} of 7</td></tr>
        <tr><td>Encounters</td><td>${world.stats.encounters} (${world.stats.driven} driven off)</td></tr>
        <tr><td>Rations eaten</td><td>${world.stats.rationsEaten}</td></tr>
        <tr><td>HP left</td><td>${world.hp}/${MAX_HP} · Warmth ${world.warmth}/${MAX_WARMTH}</td></tr>
        </table>
        <p class="press">Press R for a new mountain (seed ${world.seed + 1})</p></div>`;
    } else {
      overlayEl.style.display = 'none';
      overlayEl.innerHTML = '';
    }
  }

  return { draw };
}
