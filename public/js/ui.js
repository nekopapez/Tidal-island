// HUD, menus, panels and the minimap.
import { ITEMS, RECIPES, RECIPE_TABS, BUILDABLES, DISASTERS, GAME_DAYS, BOSS_DAY, ROLE_COST, UPGRADES, MAX_UPGRADE, upgradeCost, DISASTER_EVERY, REVIVE_COST, DAYS_PER_WAVE, NIGHT_START, STASH_RANGE, coastRadius, terrainHeight, isRiver } from '../shared.js';

const $ = (s) => document.querySelector(s);
let G = null;
export function initUI(game) { G = game; bindPanelButtons(); setupDock(); }

// ---------- collapsible HUD (tap an icon to show/hide each part) ----------
const HUD_KEY = 'ti_hud';
let hud = null, unread = 0;
function setupDock() {
  const phone = innerWidth < 760;
  try { hud = JSON.parse(localStorage.getItem(HUD_KEY)); } catch { hud = null; }
  if (!hud) hud = phone ? { stats: true, map: false, log: false, menu: false, miniClock: true } : { stats: true, map: true, log: true, menu: true, miniClock: false };
  const apply = () => {
    const g = $('#game');
    for (const k of ['stats', 'map', 'log', 'menu']) g.classList.toggle('hide-' + k, !hud[k]);
    g.classList.toggle('mini-clock', !!hud.miniClock);
    document.querySelectorAll('#dock button[data-t]').forEach(b => b.classList.toggle('on', !!hud[b.dataset.t]));
    if (hud.log) { unread = 0; $('#dkBadge').hidden = true; }
    try { localStorage.setItem(HUD_KEY, JSON.stringify(hud)); } catch { }
  };
  document.querySelectorAll('#dock button[data-t]').forEach(b => {
    b.onclick = (e) => { e.stopPropagation(); hud[b.dataset.t] = !hud[b.dataset.t]; apply(); };
    for (const ev of ['mousedown', 'pointerdown', 'touchstart']) b.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  });
  // tap the clock to shrink/grow it, tap the map to hide it
  $('#clock').onclick = (e) => { e.stopPropagation(); hud.miniClock = !hud.miniClock; apply(); };
  $('#minimap').onclick = (e) => { e.stopPropagation(); hud.map = false; apply(); };
  for (const id of ['#clock', '#mapBox', '#dock']) for (const ev of ['mousedown', 'pointerdown', 'touchstart']) $(id).addEventListener(ev, e => e.stopPropagation(), { passive: true });
  apply();
}

export function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

// ---------- messages ----------
export function log(text, kind = 'info') {
  const box = $('#log');
  const d = document.createElement('div');
  d.className = kind; d.textContent = text;
  box.appendChild(d);
  while (box.children.length > 7) box.firstChild.remove();
  if (hud && !hud.log) { unread++; const bd = $('#dkBadge'); bd.hidden = false; bd.textContent = unread > 9 ? '9+' : unread; }
  setTimeout(() => { d.style.opacity = 0; setTimeout(() => d.remove(), 1000); }, kind === 'danger' ? 12000 : 8000);
}
export function gain(lines) {
  const box = $('#gains');
  lines.forEach((t, k) => setTimeout(() => {
    const d = document.createElement('div'); d.textContent = t; box.appendChild(d);
    setTimeout(() => d.remove(), 2200);
    while (box.children.length > 5) box.firstChild.remove();
  }, k * 220));
}
let bigT = 0;
export function bigMsg(text, ms = 2500, color = '#fff') {
  const b = $('#bigMsg'); b.textContent = text; b.style.color = color; b.classList.add('show');
  clearTimeout(bigT); bigT = setTimeout(() => b.classList.remove('show'), ms);
}

let bannerT = 0;
export function dayBanner(title, sub, kind = 'day') {
  const b = $('#dayBanner');
  b.className = 'show ' + kind;
  b.querySelector('h1').textContent = title; b.querySelector('p').textContent = sub;
  clearTimeout(bannerT); bannerT = setTimeout(() => { b.className = kind; }, 4200);
}

// ---------- stats + clock ----------
export function renderStats(me) {
  if (!me) return;
  const set = (cls, v) => { const el = $(`#stats .${cls}`); el.querySelector('i').style.width = Math.max(0, v) + '%'; el.querySelector('b').textContent = Math.round(v); };
  const hpEl = $('#stats .hp'); const mh = me.maxHp || 20;
  hpEl.querySelector('i').style.width = Math.max(0, me.hp / mh * 100) + '%'; hpEl.querySelector('b').textContent = Math.ceil(me.hp);
  set('food', me.food); set('water', me.water);
  $('#dkHp').textContent = hud && !hud.stats ? Math.round(me.hp) : '';
  const c = $('#carryTxt'), p = $('#pouchTxt');
  c.textContent = `${me.carryMax >= 500 ? '🛻' : me.carryMax > 100 ? '🛒' : '✋'} ${me.carry}/${me.carryMax} kg`;
  c.className = me.carry >= me.carryMax ? 'full' : '';
  p.textContent = `👝 ${me.pouch}/${me.pouchMax}`;
  p.className = me.pouch >= me.pouchMax ? 'full' : '';
  $('#exposed').hidden = !me.exposed;
  const prog = $('#progress');
  if (me.cooking) { prog.hidden = false; prog.querySelector('span').textContent = `🔥 Cooking ${ITEMS[me.cooking.item].name}...`; G.cookUntil = performance.now() + me.cooking.left * 1000; G.cookTotal = me.cooking.total; }
  else if (me.fishing) { prog.hidden = false; prog.querySelector('span').textContent = me.fishing === 'bite' ? '❗ BITE! CLICK NOW!' : '🎣 Waiting for a bite...'; prog.querySelector('i').style.width = me.fishing === 'bite' ? '100%' : '30%'; G.cookUntil = 0; }
  else { prog.hidden = true; G.cookUntil = 0; }
}
export function tickProgress() {
  if (!G.cookUntil) return;
  const left = (G.cookUntil - performance.now()) / 1000;
  $('#progress i').style.width = Math.min(100, Math.max(0, (1 - left / G.cookTotal) * 100)) + '%';
}

export function renderClock(c) {
  if (!c) return;
  const night = c.frac >= NIGHT_START;
  $('#dayTxt').textContent = c.rescued ? `${night ? '🌙' : '☀️'} Day ${c.day} · 🚤 Rescue is here!` : `${night ? '🌙' : '☀️'} Day ${c.day} · ${c.daysLeft === 1 ? 'LAST DAY!' : c.daysLeft + ' DAYS LEFT'}`;
  const w = $('#waveTxt');
  const next = c.sched.find(d => !d.done);
  if (c.active) { const D = DISASTERS[c.active]; w.textContent = `${D.icon} ${D.name}! ${c.quake ? c.quake.left + 's' : ''}`; w.className = 'danger'; }
  else if (c.storm) { w.textContent = c.storm.phase === 'warning' ? `⛈️ Storm in ${c.storm.left}s! Get to a tent ⛺!` : `🌧️⚡ STORM! ${c.storm.left}s left · stay in a tent ⛺`; w.className = 'danger'; }
  else if (next && next.type) {
    const D = DISASTERS[next.type];
    if (next.day === c.day) { const secs = Math.max(0, Math.round((next.day - 1 + 0.3) * c.daySeconds - c.time)); w.textContent = `${D.icon} ${D.name} in ${secs}s${next.type === 'tsunami' && c.dir ? ' from the ' + c.dir.name : ''}! Get ready!`; }
    else w.textContent = `⚠️ Tomorrow: ${D.icon} ${D.name}${next.type === 'tsunami' && c.dir ? ' from the ' + c.dir.name : ''}`;
    w.className = 'warn';
  } else if (night && c.night) { w.textContent = c.night === 'boss' ? '👹 THE NIGHTMARE KING is out there...' : `🌙 Tonight: ${MONSTER_ICONS[c.night] || ''} ${c.night}s`; w.className = c.night === 'boss' ? 'danger' : ''; }
  else if (next) { w.textContent = `❓ Next disaster in ${next.day - c.day} day${next.day - c.day === 1 ? '' : 's'}`; w.className = ''; }
  else { w.textContent = c.rescued ? '🚤 Take the speedboat to the water!' : ''; w.className = ''; }
  $('.daybar i').style.width = (c.frac * 100) + '%';
  // 12-day tracker: ❓ = a disaster is coming that day (you find out which the day before)
  const wk = $('#week');
  const total = Math.max(GAME_DAYS, c.day);
  const html = Array.from({ length: Math.min(total, GAME_DAYS) }, (_, k) => {
    const day = k + 1, dis = c.sched.find(d => d.day === day);
    const icon = dis ? (dis.type ? DISASTERS[dis.type].icon : '❓') : day === BOSS_DAY ? '👹' : day;
    return `<i class="${day < c.day ? 'done' : day === c.day ? 'now' : ''}${dis ? ' wave' : ''}" title="Day ${day}">${icon}</i>`;
  }).join('') + `<i class="${c.rescued ? 'done' : ''}" title="Rescue">🚤</i>`;
  if (wk.dataset.h !== html) { wk.dataset.h = html; wk.innerHTML = html; }
  $('#wavesDone').textContent = `⚠️ Disasters survived: ${c.survived}`;
  $('#vignette').classList.toggle('night', night && !$('#vignette').classList.contains('hit'));
}
const MONSTER_ICONS = { zombie: '🧟', gremlin: '👺', dragon: '🐉', clown: '🤡' };
export function costText(cost) { return Object.entries(cost).map(([k, v]) => `${v}${ITEMS[k].kind === 'heavy' ? 'kg' : ''} ${ITEMS[k].icon}`).join(' '); }

// ---------- hotbar ----------
export function hotbarItems(me) {
  if (!me) return [];
  const list = me.tools.filter(t => !ITEMS[t].passive);
  for (const k of Object.keys(me.inv)) {
    const d = ITEMS[k];
    if (d && d.kind === 'small' && (d.food || d.water || d.heal || k.startsWith('bottle') || d.cooksTo)) list.push(k);
  }
  return list;
}
export function renderHotbar(me) {
  const bar = $('#hotbar');
  const items = hotbarItems(me);
  bar.innerHTML = items.map((k, n) => `<button class="slot ${me.selected === k ? 'on' : ''}" data-item="${k}" title="${ITEMS[k].name}">
    ${n < 9 ? `<sup>${n + 1}</sup>` : ''}${ITEMS[k].icon}${ITEMS[k].kind === 'small' ? `<sub>${me.inv[k]}</sub>` : ''}</button>`).join('');
  bar.querySelectorAll('.slot').forEach(b => b.onclick = (e) => { e.stopPropagation(); G.select(b.dataset.item); });
}

// ---------- build bar ----------
export function renderBuildBar() {
  const bar = $('#buildBar');
  bar.hidden = !G.buildMode;
  if (!G.buildMode) return;
  const keys = Object.keys(BUILDABLES);
  const cur = BUILDABLES[G.buildType];
  bar.classList.toggle('mini', !G.buildPicking);
  if (!G.buildPicking) {
    // small tag so you can see where you're building
    const ok = canAfford(cur.cost);
    bar.innerHTML = `<button class="pill" id="bChange" title="Pick something else">${cur.icon} <b>${cur.name}</b> <small style="${ok ? '' : 'color:#ffa8a8'}">${costShort(cur.cost)}${ok ? '' : ' (need more)'}</small> <span>▲ Change</span></button>
      <button class="pill done" id="bDone" title="Stop building">✓ Done</button>`;
    $('#bChange').onclick = (e) => { e.stopPropagation(); G.buildPicking = true; renderBuildBar(); };
    $('#bDone').onclick = (e) => { e.stopPropagation(); G.toggleBuild(); };
    return;
  }
  bar.innerHTML = `<div class="tip head">Pick what to build 👇</div>` + keys.map((k, n) => {
    const b = BUILDABLES[k]; const ok = canAfford(b.cost);
    return `<button class="slot ${G.buildType === k ? 'on' : ''}" data-b="${k}" style="${ok ? '' : 'opacity:.55'}"><sup>${n + 1}</sup>${b.icon}<small>${b.name}</small><small>${costShort(b.cost)}</small></button>`;
  }).join('') + `<div class="tip">${G.touch ? 'Then aim with the + and tap 👊 to build. Hold 👊 on a wall to remove it.' : 'Then click to build · Right-click a wall to remove it · B to exit'}</div>`;
  bar.querySelectorAll('.slot').forEach(b => b.onclick = (e) => { e.stopPropagation(); pickBuild(b.dataset.b); });
}
export function pickBuild(type) {
  G.buildType = type; G.buildPicking = false;
  renderBuildBar(); G.updateGhostModel?.();
  gain([`${BUILDABLES[type].icon} ${G.touch ? 'Aim with the + and tap 👊 to place it' : 'Click where you want to place it'}`]);
}

// ---------- resources helpers ----------
export function nearStash() {
  if (!G.L) return false;
  const spots = [G.base, ...[...G.placed.values()].filter(p => p.data.type === 'crate').map(p => p.data)];
  return spots.some(s => (s.x - G.L.x) ** 2 + (s.z - G.L.z) ** 2 < STASH_RANGE * STASH_RANGE);
}
export function have(k) { return (G.me?.inv[k] || 0) + (nearStash() ? (G.stash[k] || 0) : 0); }
export function canAfford(cost) { return Object.keys(cost).every(k => have(k) >= cost[k]); }
export function costChips(cost) {
  return Object.entries(cost).map(([k, v]) => `<span class="chip ${have(k) >= v ? '' : 'no'}">${ITEMS[k].icon} ${v}${ITEMS[k].kind === 'heavy' ? 'kg' : ''} ${ITEMS[k].name} <small>(${have(k)})</small></span>`).join('');
}
function costShort(cost) { return Object.entries(cost).map(([k, v]) => `${v}${ITEMS[k].icon}`).join(' '); }

// ---------- panels ----------
function bindPanelButtons() {
  document.querySelectorAll('#sideBtns button').forEach(b => b.onclick = (e) => {
    e.stopPropagation();
    const p = b.dataset.panel;
    if (p === 'build') G.toggleBuild(); else togglePanel(p);
  });
  $('#panel .x').onclick = (e) => { e.stopPropagation(); closePanel(); };
  for (const id of ['#panel', '#sideBtns', '#hotbar', '#buildBar', '#prompt', '#overlay', '#chatBox']) {
    const el = $(id);
    for (const ev of ['mousedown', 'pointerdown', 'touchstart', 'wheel']) el.addEventListener(ev, e => e.stopPropagation(), { passive: true });
  }
}
export function togglePanel(name) { if (G.panel === name) closePanel(); else openPanel(name); }
export function openPanel(name) {
  G.panel = name; $('#panel').hidden = false; refreshPanel();
  document.querySelectorAll('#sideBtns button').forEach(b => b.classList.toggle('on', b.dataset.panel === name));
}
export function closePanel() {
  G.panel = null; $('#panel').hidden = true;
  document.querySelectorAll('#sideBtns button').forEach(b => b.classList.toggle('on', b.dataset.panel === 'build' && G.buildMode));
}
export function refreshPanel() {
  if (!G.panel || !G.me) return;
  const head = $('#panel h2'), realBody = $('#panel .panel-body');
  // only touch the DOM when something actually changed (so buttons stay clickable)
  let html = '';
  const body = { set innerHTML(h) { html = h; }, querySelectorAll: (q) => realBody.querySelectorAll(q) };
  const commit = () => {
    if (realBody.dataset.h === G.panel + html) return false;
    realBody.dataset.h = G.panel + html; realBody.innerHTML = html; return true;
  };
  const me = G.me;
  const stashNote = nearStash() ? '<div class="note ok">📦 Near the team stash: you can use stash materials.</div>' : '<div class="note">Tip: stand near the 📦 Team Stash to use materials stored there.</div>';
  if (G.panel === 'craft') {
    head.textContent = '🔨 Crafting';
    G.craftTab ||= 'tools';
    const tabs = `<div class="tabs">${Object.entries(RECIPE_TABS).map(([k, v]) => `<button class="tab ${G.craftTab === k ? 'on' : ''}" data-tab="${k}">${v}</button>`).join('')}</div>`;
    body.innerHTML = tabs + stashNote + RECIPES.filter(r => r.cat === G.craftTab).map(r => {
      const it = ITEMS[r.out];
      const owned = it.kind === 'tool' && me.tools.includes(r.out);
      return `<div class="recipe"><div class="ic">${it.icon}</div><div class="info"><div class="nm">${it.name}</div><div class="ds">${r.desc}</div>${costChips(r.cost)}</div>
        <button data-r="${r.id}" ${owned || !canAfford(r.cost) ? 'disabled' : ''}>${owned ? '✔ Have' : 'Craft'}</button></div>`;
    }).join('') + (G.craftTab === 'tools' ? `<div class="recipe"><div class="ic">🗿</div><div class="info"><div class="nm">Revive a passenger</div><div class="ds">Walk up to a stone passenger and press E.</div>${costChips(REVIVE_COST)}</div></div>` : '');
    if (!commit()) return;
    body.querySelectorAll('button[data-tab]').forEach(b => b.onclick = () => { G.craftTab = b.dataset.tab; refreshPanel(); });
    body.querySelectorAll('button[data-r]').forEach(b => b.onclick = () => G.send('craft', { id: b.dataset.r }));
  } else if (G.panel === 'bag') {
    head.textContent = '🎒 Your Bag';
    const heavy = ['wood', 'stone', 'iron'].filter(k => me.inv[k]);
    const small = Object.keys(me.inv).filter(k => ITEMS[k]?.kind === 'small');
    body.innerHTML = `<div class="note">✋ Carrying <b>${me.carry}/${me.carryMax} kg</b> ${me.tools.includes('wagon') ? '(🛒 wagon)' : '(craft a 🛒 Wagon to carry more)'} · 👝 Pouch <b>${me.pouch}/${me.pouchMax}</b></div>
      <h3>Materials</h3><div class="grid-items">${heavy.map(k => `<div class="it"><div class="top"><b>${ITEMS[k].icon}</b>${me.inv[k]} kg</div>${ITEMS[k].name}</div>`).join('') || '<i>Nothing yet. Chop some trees!</i>'}</div>
      <h3>Pouch</h3><div class="grid-items">${small.map(k => {
        const d = ITEMS[k]; const usable = d.food || d.water || d.heal;
        return `<div class="it"><div class="top"><b>${d.icon}</b>×${me.inv[k]}</div>${d.name}${d.food ? `<small>+${d.food} food</small>` : ''}${d.water ? `<small>+${d.water} water</small>` : ''}${d.cooksTo ? '<small>Cook at a campfire 🔥</small>' : ''}
        ${usable ? `<button data-use="${k}">${d.water && !d.food ? 'Drink' : d.heal && !d.food ? 'Use' : 'Eat'}</button>` : ''}</div>`;
      }).join('') || '<i>Empty</i>'}</div>
      <h3>Tools</h3><div class="grid-items">${me.tools.map(k => `<div class="it"><div class="top"><b>${ITEMS[k].icon}</b></div>${ITEMS[k].name}</div>`).join('')}</div>`;
    if (!commit()) return;
    body.querySelectorAll('button[data-use]').forEach(b => b.onclick = () => { G.select(b.dataset.use); setTimeout(() => G.send('use', {}), 60); });
  } else if (G.panel === 'stash') {
    head.textContent = '📦 Team Stash';
    const keys = Object.keys(G.stash).filter(k => G.stash[k] > 0);
    body.innerHTML = `<div class="note">Everyone on the island shares this stash. Workers bring what they gather here. Crafting and building near any stash crate can use it.</div>
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin:8px 0"><button class="btn" id="depAll">⬇ Put everything in</button><button class="btn alt" id="depMat">⬇ Put in (keep food)</button></div>
      <div class="grid-items">${keys.map(k => `<div class="it"><div class="top"><b>${ITEMS[k].icon}</b>${G.stash[k]}${ITEMS[k].kind === 'heavy' ? ' kg' : ''}</div>${ITEMS[k].name}
        <div style="display:flex;gap:4px"><button data-w="${k}" data-n="${ITEMS[k].kind === 'heavy' ? 5 : 1}">Take ${ITEMS[k].kind === 'heavy' ? '5kg' : '1'}</button><button data-w="${k}" data-n="999">All</button></div></div>`).join('') || '<i>The stash is empty.</i>'}</div>`;
    if (!commit()) return;
    $('#depAll').onclick = () => G.send('stash', { action: 'deposit' });
    $('#depMat').onclick = () => G.send('stash', { action: 'deposit', keepFood: true });
    body.querySelectorAll('button[data-w]').forEach(b => b.onclick = () => G.send('stash', { action: 'withdraw', item: b.dataset.w, amount: +b.dataset.n }));
  } else if (G.panel === 'upgrades') {
    head.textContent = '⬆️ Upgrades';
    const lv = G.clock?.upgrades || {};
    body.innerHTML = stashNote + '<div class="note">Each upgrade makes the WHOLE group better, including ones you build later.</div>' + Object.entries(UPGRADES).map(([k, u]) => {
      const l = lv[k] || 1, max = l >= MAX_UPGRADE, cost = upgradeCost(k, l);
      const stars = '⭐'.repeat(l) + '<span style="opacity:.25">' + '⭐'.repeat(MAX_UPGRADE - l) + '</span>';
      return `<div class="recipe"><div class="ic">${u.icon}</div><div class="info"><div class="nm">${u.name} · Level ${l}</div><div>${stars}</div><div class="ds">${u.desc}</div>${max ? '' : costChips(cost)}</div>
        <button data-up="${k}" ${max || !canAfford(cost) ? 'disabled' : ''}>${max ? 'MAX' : 'Upgrade'}</button></div>`;
    }).join('');
    if (!commit()) return;
    body.querySelectorAll('button[data-up]').forEach(b => b.onclick = () => G.send('upgrade', { kind: b.dataset.up }));
  } else if (G.panel === 'help') {
    head.textContent = '❓ How to survive';
    body.innerHTML = '<button class="btn" id="replayIntro">🎬 Watch the intro movie again</button>' + helpHtml();
    if (commit()) $('#replayIntro').onclick = () => G.playIntro();
  }
}
export function helpHtml() {
  const rc = (r) => costText(ROLE_COST[r]);
  return `<ul>
  <li><b>Goal:</b> you have <b>${GAME_DAYS} days</b> until the rescue boat comes. Survive them, then take the 🚤 speedboat to the water to win!</li>
  <li><b>A big disaster hits every ${DISASTER_EVERY} days</b> (❓ on the day tracker). The day before, you find out which one: 🌊 <b>Tsunami</b> (build tall walls on the side it comes from), 🌋 <b>Earthquake</b> (walls crack, stone and iron hold best), or 🌪️ <b>Tornado</b> (it tears across the island; hide under a roof or in a tent).</li>
  <li><b>Monsters:</b> each night ONE kind comes: 🧟 zombies, 👺 gremlins, 🐉 dragons or 🤡 evil clowns. On day 1 they have 10 health and do 5 damage, but <b>every day they get stronger and bigger</b>! You have 20 health.</li>
  <li>🚙 Build a <b>Monster Car</b> (Build menu), press E to hop in and <b>ram monsters</b>. Press E again to get out.</li>
  <li>⬆️ Open <b>Upgrades</b> to make your workers faster and your soldiers, archers, turrets, lasers and bow turrets stronger.</li>
  <li>👹 On <b>night ${BOSS_DAY}</b> the huge <b>Nightmare King</b> comes. He stays until you beat him!</li>
  <li><b>Helpers:</b> wake up the 🗿 stone passengers or hire 🏝️ castaways (yellow dots on the map): 🪓 Worker or 🛡️ Soldier costs ${rc('worker')}, 🏹 Archer costs ${rc('archer')}. Helpers have 20 health.</li>
  <li><b>Defenses:</b> build 🗼 <b>Turrets</b> (5 damage), 🔆 <b>Lasers</b> (10 damage) and 🏹 <b>Bow Turrets</b> (fast arrows, long range) from the Build menu. Each has 100 health. 🔥 Campfires make force fields monsters can't get through.</li>
  <li><b>Controls:</b> WASD move · Space jump · Shift sprint · Right-drag camera · Zoom with wheel, +/− or the ＋/－ buttons · Left click use/hit · E interact · R / T hire as soldier / archer · 1-9 hotbar · C craft · B build · I bag · Enter chat</li>
  <li>🪓 Chop trees for wood, pick 🍃 leafy bushes, ⛏️ mine stone, coal and iron (craft a pickaxe first). Carry 100 kg; drop extras at the 📦 Team Stash.</li>
  <li>🍗 Keep food and 💧 water up: berries, coconuts, fish, crabs, streams. ⛈️ Storms hurt anyone outside, so build ⛺ tents.</li>
  </ul>`;
}

// ---------- overlays ----------
export function overlay(html, buttons = []) {
  const o = $('#overlay'); o.hidden = false;
  const c = o.querySelector('.ov-card');
  c.innerHTML = html + `<div>${buttons.map((b, k) => `<button class="btn ${k ? 'alt' : ''}" data-k="${k}">${b.label}</button>`).join('')}</div>`;
  c.querySelectorAll('button[data-k]').forEach(btn => btn.onclick = () => { const b = buttons[+btn.dataset.k]; if (!b.keep) hideOverlay(); b.fn?.(); });
}
export function hideOverlay() { $('#overlay').hidden = true; }

// ---------- minimap ----------
let mapBase = null;
const MAP_R = 355;
function toMap(x, z, W) { return [W / 2 + x / MAP_R * W / 2, W / 2 + z / MAP_R * W / 2]; }
export function drawMinimap() {
  const cv = $('#minimap'), ctx = cv.getContext('2d'), W = cv.width;
  if (!mapBase) {
    mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = W;
    const m = mapBase.getContext('2d');
    m.fillStyle = '#1c7ed6'; m.fillRect(0, 0, W, W);
    for (let px = 0; px < W; px += 2) for (let py = 0; py < W; py += 2) {
      const x = (px - W / 2) / (W / 2) * MAP_R, z = (py - W / 2) / (W / 2) * MAP_R;
      const h = terrainHeight(x, z, G.seed);
      if (isRiver(x, z, G.seed)) m.fillStyle = '#4dabf7';
      else if (h > 9) m.fillStyle = '#8c8478';
      else if (h > 0.9) m.fillStyle = h > 5 ? '#2f7a32' : h > 2.4 ? '#2b8a3e' : '#37b24d';
      else if (h > -0.05) m.fillStyle = '#ffe8a3';
      else if (h > -3) m.fillStyle = '#4dabf7';
      else continue;
      m.fillRect(px, py, 2, 2);
    }
    for (const cv2 of G.caves) { const [cx, cy] = toMap(cv2.x, cv2.z, W); m.fillStyle = '#495057'; m.beginPath(); m.arc(cx, cy, 5, 0, 7); m.fill(); }
  }
  ctx.drawImage(mapBase, 0, 0);
  const dot = (x, z, color, r = 3) => { const [a, b] = toMap(x, z, W); ctx.fillStyle = color; ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fill(); };
  // shelter blocks
  ctx.fillStyle = '#a0703c';
  for (const b of G.world.blocks.values()) if (b.type !== 'bedrock' && b.l === 0) { const [a, c] = toMap(b.i * 2 + 1, b.j * 2 + 1, W); ctx.fillRect(a - 1, c - 1, 2, 2); }
  dot(G.base.x, G.base.z, '#f59f00', 4);
  if (G.clock?.tornado) { const [tx, tz] = toMap(G.clock.tornado.x, G.clock.tornado.z, W); ctx.font = '16px sans-serif'; ctx.fillText('🌪️', tx - 8, tz + 6); }
  const [cx, cz] = toMap(G.crash.x, G.crash.z, W); ctx.font = '12px sans-serif'; ctx.fillText('✈️', cx - 7, cz + 5);
  for (const m of G.monsters.values()) dot(m.x, m.z, m.type === 'crab' ? '#e8590c' : '#e03131', m.boss ? 5 : 2.5);
  for (const n of G.npcs.values()) if (n.state === 'awake') dot(n.x, n.z, n.role === 'soldier' ? '#4263eb' : '#2f9e44', 2.5);
  for (const n of G.npcs.values()) if (n.state === 'castaway') dot(n.x, n.z, '#ffd43b', 3);
  for (const p of G.players.values()) if (p.id !== G.you) dot(p.x, p.z, '#ffffff', 3.5);
  // me + view direction
  const [mx, mz] = toMap(G.L.x, G.L.z, W);
  ctx.save(); ctx.translate(mx, mz); ctx.rotate(-G.cam.yaw + Math.PI);
  ctx.fillStyle = '#ffd43b'; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.moveTo(0, -7); ctx.lineTo(5, 5); ctx.lineTo(-5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.restore();
  // wave direction
  const c = G.clock;
  const wv = c?.wave || c?.dir;
  if (wv) {
    ctx.save(); ctx.translate(W / 2, W / 2); ctx.rotate(Math.atan2(wv.vz, wv.vx));
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 3; ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.moveTo(-W / 2 + 12, 0); ctx.lineTo(-W / 2 + 40, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-W / 2 + 46, 0); ctx.lineTo(-W / 2 + 36, -6); ctx.lineTo(-W / 2 + 36, 6); ctx.fill();
    ctx.restore();
    ctx.font = 'bold 14px sans-serif'; ctx.fillText('🌊', W / 2 - wv.vx * (W / 2 - 14) - 9, W / 2 - wv.vz * (W / 2 - 14) + 5);
  }
  ctx.fillStyle = '#fff'; ctx.font = 'bold 12px sans-serif'; ctx.fillText('N', W / 2 - 4, 13);
}
