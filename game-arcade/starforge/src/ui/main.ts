// Starforge page: boots the game, runs the clock, and draws the three columns and every panel.
// Game rules live in src/core; this file only reads the state and calls the actions.
import './style.css';
import { GENERATORS, CARRY_SHARE } from '../config/generators.ts';
import { UPGRADE_BY_ID } from '../config/upgrades.ts';
import { ACHIEVEMENTS } from '../config/achievements.ts';
import { SKILLS, LAWS, CHALLENGES, SEEDS, GOODS, FLARES, COMET_EFFECTS, SUPERNOVA_MIN_CORES, type SeedId, type GoodId, type FlareId, type LawId, type ChallengeId } from '../config/depth.ts';
import { newState, STEP, type State } from '../core/state.ts';
import { rates, mods, genPrice, bulkPrice, maxAffordable, sellValue, upgradeCost, availableUpgrades, plotState, achCount, ACH_TOTAL, type Rates } from '../core/economy.ts';
import {
  step, advance, click, buy, sell, buyUpgrade, buyAllUpgrades, catchComet, collapse, coresOnCollapse, nextCoreAt, buySkill,
  supernova, singularitiesOnSupernova, lawSlots, lawUnlocked, plant, harvest, plotCount, seedUnlocked, seedCost, marketBuy, marketSell,
  marketCap, unitPrice, castFlare, flareCost, maxMana, popLeech, applyOffline, gardenOpen, marketOpen, flaresOpen, canOwnType, events,
} from '../core/game.ts';
import { load, save, exportCode, importCode, SAVE_KEY } from '../core/save.ts';
import { fmt as fmtN, fmtTime, pct } from '../core/num.ts';
import { Fx } from './fx.ts';

type SfxApi = { play(n: string): void; setMuted(m: boolean): void; muted: boolean };
const Sfx = () => (window as unknown as { Sfx?: SfxApi }).Sfx;
const sfx = (n: string) => { try { Sfx()?.play(n); } catch { /* sound is optional */ } };
const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
const esc = (t: string) => t.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]!));

let s: State = load() ?? (() => {
  const fresh = newState();
  // first visit: follow the system's reduced-motion preference
  fresh.settings.reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  return fresh;
})();
const fmt = (n: number) => fmtN(n, s.settings.numbers);
const fx = new Fx($<HTMLCanvasElement>('star'), $<HTMLCanvasElement>('fx'));
let R: Rates = rates(s);

// ---------- Clock: fixed 0.1 s steps from elapsed wall time ----------
let lastWall = Date.now(), acc = 0;
function pump() {
  const now = Date.now();
  const dt = (now - lastWall) / 1000;
  lastWall = now;
  if (dt <= 0) return;
  if (dt > 600) { s.savedAt = now - dt * 1000; welcomeBack(applyOffline(s, now)); return; } // asleep: offline rules
  if (dt > 2) { advance(s, dt); return; }                // a throttled background tab: catch up exactly
  acc += dt;
  let n = Math.floor(acc / STEP); acc -= n * STEP;
  while (n-- > 0) step(s);
}

// ---------- Buying mode ----------
let mode: 'buy' | 'sell' = 'buy', qty: number | 'max' = 1;
for (const b of $('modeSeg').querySelectorAll('button')) b.addEventListener('click', () => { mode = b.dataset.mode as 'buy' | 'sell'; segOn('modeSeg', b); refreshGens(); });
for (const b of $('qtySeg').querySelectorAll('button')) b.addEventListener('click', () => { qty = b.dataset.q === 'max' ? 'max' : Number(b.dataset.q); segOn('qtySeg', b); refreshGens(); });
function segOn(id: string, on: Element) { for (const b of $(id).querySelectorAll('button')) b.classList.toggle('on', b === on); }

// ---------- The star ----------
$('starBtn').addEventListener('click', e => {
  const got = click(s);
  if (got <= 0) { fx.float(e.clientX, e.clientY, s.challenge === 'handsoff' ? 'Hands off!' : 'Stillness…', '#a29dd8', 14); return; }
  const x = e.clientX || $('starBtn').getBoundingClientRect().left + 80, y = e.clientY || $('starBtn').getBoundingClientRect().top + 80;
  fx.burst(x, y, `+${fmt(got)}`);
  sfx('pop');
});

// ---------- Generators ----------
const genRows: HTMLButtonElement[] = [];
function buildGens() {
  const ol = $('gens');
  ol.innerHTML = '';
  GENERATORS.forEach((g, i) => {
    const li = document.createElement('li');
    const b = document.createElement('button');
    b.className = 'sf-gen'; b.dataset.tip = `gen:${i}`;
    b.innerHTML = `<span class="sf-gen-ic">${g.icon}</span><span><div class="sf-gen-name"></div><div class="sf-gen-sub"></div></span><span class="sf-gen-right"><div class="sf-gen-owned"></div><div class="sf-gen-price"></div></span>`;
    b.addEventListener('click', () => {
      if (b.classList.contains('locked')) return;
      if (mode === 'buy') { const n = buy(s, i, qty); if (n) sfx('buy'); else if (!canOwnType(s, i)) toast('Narrow Foundry', 'This challenge allows only three kinds of generator.'); }
      else if (sell(s, i, qty)) sfx('click');
      R = rates(s); refreshGens(); tipEl = b; showTip(b);
    });
    li.append(b); ol.append(li); genRows.push(b);
  });
}
function refreshGens() {
  const m = R.m;
  const highest = s.gens.reduce((h, n, i) => (n > 0 ? i : h), -1);
  GENERATORS.forEach((g, i) => {
    const b = genRows[i], owned = s.gens[i];
    const hidden = i > highest + 2 && owned === 0;
    b.parentElement!.hidden = hidden;
    if (hidden) return;
    const locked = i > highest + 1 && owned === 0 && s.dust < g.baseCost;
    b.classList.toggle('locked', locked);
    b.classList.toggle('sell', mode === 'sell');
    const name = b.querySelector('.sf-gen-name')!, sub = b.querySelector('.sf-gen-sub')!, own = b.querySelector('.sf-gen-owned')!, price = b.querySelector('.sf-gen-price')!;
    name.textContent = locked ? '? ? ?' : g.name;
    sub.textContent = locked ? `Costs ${fmt(g.baseCost)}` : owned ? `${fmt(R.perGen[i])}/s` : g.blurb.slice(0, 44) + (g.blurb.length > 44 ? '…' : '');
    own.textContent = owned ? String(owned) : '';
    if (mode === 'buy') {
      const n = qty === 'max' ? Math.max(1, maxAffordable(s, i, m)) : qty;
      const cost = bulkPrice(s, i, n, m);
      price.textContent = `${qty === 'max' ? `×${n} ` : ''}${fmt(cost)}`;
      const can = cost <= s.dust && canOwnType(s, i);
      b.classList.toggle('can', can && !locked); b.classList.toggle('cant', !can && !locked);
    } else {
      const n = qty === 'max' ? owned : Math.min(owned, qty);
      price.textContent = n ? `+${fmt(sellValue(s, i, n, m))}` : '—';
      b.classList.toggle('can', n > 0); b.classList.remove('cant');
    }
  });
}

// ---------- Upgrades ----------
let upgKey = '';
$('upgGrid').addEventListener('click', e => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('.sf-upg');
  if (!t) return;
  if (buyUpgrade(s, t.dataset.id!)) { sfx('buy'); R = rates(s); refreshUpgrades(true); hideTip(); }
  else sfx('bad');
});
$('buyAllBtn').addEventListener('click', () => { const n = buyAllUpgrades(s); if (n) { sfx('buy'); toast('Upgrades', `Bought ${n} upgrade${n > 1 ? 's' : ''}.`); refreshUpgrades(true); } });
function refreshUpgrades(force = false) {
  const m = R.m, list = availableUpgrades(s, m);
  const key = list.map(u => u.id).join(',');
  const grid = $('upgGrid');
  if (force || key !== upgKey) {
    upgKey = key;
    grid.innerHTML = list.map(u => `<button class="sf-upg g-${u.group}" data-id="${u.id}" data-tip="upg:${u.id}" aria-label="${esc(u.name)}">${u.icon}<small>${u.group === 'gen' ? GENERATORS.findIndex(g => g.icon === u.icon) + 1 : ''}</small></button>`).join('');
  }
  let can = 0;
  for (const el of grid.children as HTMLCollectionOf<HTMLElement>) {
    const u = UPGRADE_BY_ID[el.dataset.id!], ok = upgradeCost(s, u, m) <= s.dust;
    el.classList.toggle('can', ok); if (ok) can++;
  }
  $('upgCount').textContent = `${Object.keys(s.upg).length} owned · ${list.length} available`;
  $('upgNote').textContent = s.challenge === 'frugal' ? 'Frugal challenge: no upgrades this run.' : list.length ? '' : 'New upgrades appear as you own more generators, click more and gather more stardust.';
  ($('buyAllBtn') as HTMLButtonElement).disabled = !can;
  tabDot('upgrades', can > 0);
}

// ---------- Tooltips (payback times and more) ----------
const tip = $('tip');
let tipEl: HTMLElement | null = null;
document.addEventListener('mouseover', e => { const el = (e.target as HTMLElement).closest<HTMLElement>('[data-tip]'); if (el !== tipEl) { tipEl = el; if (el) showTip(el); else hideTip(); } });
document.addEventListener('mousemove', e => { if (!tip.hidden) placeTip(e.clientX, e.clientY); });
function hideTip() { tip.hidden = true; tipEl = null; }
function placeTip(x: number, y: number) {
  const w = tip.offsetWidth, h = tip.offsetHeight;
  tip.style.left = `${Math.min(innerWidth - w - 8, x + 16)}px`;
  tip.style.top = `${Math.min(innerHeight - h - 8, y + 16)}px`;
}
const kv = (k: string, v: string, cls = '') => `<div class="k"><span>${k}</span><span class="${cls}">${v}</span></div>`;
function income(st: State, r = rates(st)) { return r.dps; }
function showTip(el: HTMLElement) {
  const [kind, id] = el.dataset.tip!.split(':');
  let html = '';
  if (kind === 'gen') {
    const i = Number(id), g = GENERATORS[i], m = R.m, owned = s.gens[i];
    const each = owned ? R.perGen[i] / owned : g.baseRate * m.genMult[i] * R.global;
    const n = mode === 'buy' ? (qty === 'max' ? Math.max(1, maxAffordable(s, i, m)) : qty) : 0;
    html = `<h4>${g.icon} ${esc(g.name)}</h4><div class="q">${esc(g.blurb)}</div>${kv('Owned', String(owned))}${kv('Each makes', `${fmt(each)}/s`)}`;
    if (owned) html += kv('All together', `${fmt(R.perGen[i])}/s (${pct((R.perGen[i] / Math.max(R.dps, 1e-9)) * 100)})`) + kv('Made this run', fmt(s.genEarned[i]));
    if (n) {
      const cost = bulkPrice(s, i, n, m), base = income(s);
      s.gens[i] += n; const gain = income(s) - base; s.gens[i] -= n;
      html += kv(`Price for ${n}`, fmt(cost), cost > s.dust ? 'warn' : '');
      if (gain > 0) html += kv('Pays for itself in', fmtTime(cost / gain), 'good');
      if (cost > s.dust) html += kv('Affordable in', R.dps > 0 ? fmtTime((cost - s.dust) / R.dps) : '∞');
    }
  } else if (kind === 'upg') {
    const u = UPGRADE_BY_ID[id], cost = upgradeCost(s, u, R.m), base = income(s);
    s.upg[id] = 1; const after = rates(s); delete s.upg[id];
    const gain = after.dps - base, clickGain = after.click - R.click;
    html = `<h4>${u.icon} ${esc(u.name)}</h4><div>${esc(u.desc)}</div>${kv('Price', fmt(cost), cost > s.dust ? 'warn' : '')}`;
    if (gain > 1e-9) html += kv('Production', `+${fmt(gain)}/s`) + kv('Pays for itself in', fmtTime(cost / gain), 'good');
    if (clickGain > 1e-9) html += kv('Per click', `+${fmt(clickGain)}`);
    if (cost > s.dust && R.dps > 0) html += kv('Affordable in', fmtTime((cost - s.dust) / R.dps));
  } else if (kind === 'ach') {
    const a = ACHIEVEMENTS.find(x => x.id === id)!;
    html = `<h4>${s.ach[id] ? '★' : '☆'} ${esc(a.name)}</h4><div>${esc(a.desc)}</div>${kv('Bonus', s.ach[id] ? '+1% production' : 'not yet', s.ach[id] ? 'good' : '')}`;
  } else if (kind === 'skill') {
    const k = SKILLS.find(x => x.id === id)!;
    const reqs = k.req.map(r => SKILLS.find(x => x.id === r)!.name).join(', ');
    html = `<h4>${esc(k.name)}</h4><div>${esc(k.desc)}</div>${kv('Cost', `${k.cost} core${k.cost > 1 ? 's' : ''}`, s.cores < k.cost && !s.skills[id] ? 'warn' : '')}${reqs ? kv('Needs', esc(reqs)) : ''}${s.skills[id] ? kv('', 'Owned', 'good') : ''}`;
  } else if (kind === 'text') html = el.dataset.text ?? '';
  if (!html) return hideTip();
  tip.innerHTML = html; tip.hidden = false;
  const r = el.getBoundingClientRect(); placeTip(r.right - 10, r.top);
}

// ---------- Tabs ----------
let tab = 'upgrades';
for (const b of $('tabs').querySelectorAll<HTMLButtonElement>('button')) b.addEventListener('click', () => {
  tab = b.dataset.tab!;
  for (const x of $('tabs').querySelectorAll('button')) x.classList.toggle('on', x === b);
  for (const p of document.querySelectorAll('.sf-panel')) p.classList.toggle('on', p.id === `panel-${tab}`);
  panelHtml = ''; renderPanel(true);
});
function tabDot(name: string, on: boolean) {
  const b = $('tabs').querySelector(`[data-tab="${name}"]`)!;
  const has = !!b.querySelector('.dot');
  if (on && !has) b.insertAdjacentHTML('beforeend', '<span class="dot"></span>'); else if (!on && has) b.querySelector('.dot')!.remove();
}
for (const b of document.querySelectorAll<HTMLButtonElement>('.sf-mobile-tabs button')) b.addEventListener('click', () => {
  for (const x of document.querySelectorAll('.sf-mobile-tabs button')) x.classList.toggle('on', x === b);
  for (const c of document.querySelectorAll('.sf-col')) c.classList.toggle('on', c.id === b.dataset.col);
  fx.resize();
});

// Panels re-render from HTML strings, but never while the pointer is held down on one
// (so a click is never lost to a re-render between press and release).
let panelHtml = '', holding = false;
document.addEventListener('pointerdown', e => { holding = !!(e.target as HTMLElement).closest('.sf-panel'); });
document.addEventListener('pointerup', () => { holding = false; });
function renderPanel(force = false) {
  if (tab === 'upgrades' || (holding && !force)) return;
  const el = $(`panel-${tab}`);
  const html = tab === 'ach' ? achPanel() : tab === 'prestige' ? prestigePanel() : tab === 'games' ? gamesPanel() : tab === 'stats' ? statsPanel() : settingsPanel();
  if (html !== panelHtml) { panelHtml = html; el.innerHTML = html; if (tab === 'settings') bindSettings(); }
}

// ---------- Feats ----------
function achPanel() {
  const n = achCount(s), per = 1 + R.m.catalog / 100;
  return `<div class="sf-panel-head"><span><b>${n}</b> / ${ACH_TOTAL} feats</span><span>+${pct(n * per)} production</span></div>
  <div class="sf-ach-grid">${ACHIEVEMENTS.map(a => `<div class="sf-ach ${s.ach[a.id] ? 'got' : ''}" data-tip="ach:${a.id}">${s.ach[a.id] ? '★' : '·'}</div>`).join('')}</div>
  <p class="sf-note" style="margin-top:12px">Every feat adds 1% to production for good, even after you collapse the star. Star Catalog upgrades make each one stronger.</p>`;
}

// ---------- Collapse, skills, challenges, supernova ----------
let nextLaws: LawId[] = [...s.activeLaws];
function prestigePanel() {
  const gain = coresOnCollapse(s), nextAt = nextCoreAt(s), m = R.m;
  const prevAt = Math.max(0, ((Math.floor(Math.cbrt(s.allEarned / 1e11) * (1 + m.coreGain / 100))) / (1 + m.coreGain / 100)) ** 3 * 1e11);
  const prog = Math.max(0, Math.min(1, (s.allEarned - prevAt) / Math.max(1, nextAt - prevAt)));
  let h = `<section><div class="sf-card ${gain >= Math.max(10, s.coresEarned) ? 'hot' : ''}">
    <h3>Collapse the star</h3>
    <p>Collapsing ends this run: your stardust, generators and upgrades are gone, but you gain <b>cores</b>. Each core ever earned adds <b>+1% production</b> for good, and cores buy skills below. Feats, skills and challenge rewards stay.</p>
    <div class="sf-row"><span class="sf-grow">Cores from collapsing now: <b class="num">${fmt(gain)}</b></span><button class="sf-btn" data-act="collapse" ${gain > 0 || s.challenge ? '' : 'disabled'}>Collapse</button></div>
    <div class="sf-row"><span class="sf-grow sf-note" style="padding:0">Next core at ${fmt(nextAt)} stardust gathered in total (now ${fmt(s.allEarned)})</span></div>
    <div class="sf-bar"><i style="width:${(prog * 100).toFixed(1)}%"></i></div>
    <p>Cores: <b class="num">${fmt(s.cores)}</b> to spend · <b class="num">${fmt(s.coresEarned)}</b> earned · heat +${pct(s.coresEarned)} production</p>
  </div></section>`;
  // skill tree
  const pos = (k: typeof SKILLS[number]) => [50 + k.x * 14, 7 + k.y * 14.5];
  const lines = SKILLS.flatMap(k => k.req.map(r => { const a = pos(k), b = pos(SKILLS.find(x => x.id === r)!); return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="${s.skills[k.id] ? 'lit' : ''}" vector-effect="non-scaling-stroke"/>`; })).join('');
  h += `<section><h3>Skill tree</h3><div class="sf-tree"><svg viewBox="0 0 100 100" preserveAspectRatio="none">${lines}</svg>${SKILLS.map(k => {
    const [x, y] = pos(k), have = !!s.skills[k.id], reqOk = k.req.every(r => s.skills[r]);
    const cls = have ? 'have' : reqOk && s.cores >= k.cost ? 'can' : reqOk ? '' : 'no';
    return `<button class="sf-node ${cls}" style="left:${x}%;top:${y}%" data-act="skill" data-id="${k.id}" data-tip="skill:${k.id}">${esc(k.name.split(' ')[0])}<br>${have ? '✓' : k.cost}</button>`;
  }).join('')}</div></section>`;
  // challenges
  if (s.collapses > 0 || s.challenge) {
    h += `<section><h3>Challenges</h3><p>A challenge collapses the star (you still get your cores) and starts a run with a restriction. Reach the goal in that run to earn its reward for good.</p>`;
    for (const c of CHALLENGES) {
      const active = s.challenge === c.id, done = !!s.done[c.id];
      h += `<div class="sf-card ${active ? 'hot' : ''}"><div class="sf-row"><b class="sf-grow">${esc(c.name)} ${done ? '✓' : ''}</b>${active ? `<button class="sf-btn small ghost" data-act="abandon">Abandon</button>` : `<button class="sf-btn small" data-act="challenge" data-id="${c.id}" ${s.challenge ? 'disabled' : ''}>Start</button>`}</div>
        <p>${esc(c.desc)} Goal: ${fmt(c.goal)} stardust in the run. Reward: <b>${esc(c.reward)}</b>.</p>
        ${active ? `<div class="sf-bar"><i style="width:${Math.min(100, (s.runEarned / c.goal) * 100).toFixed(1)}%"></i></div>` : ''}</div>`;
    }
    h += '</section>';
  }
  // supernova and laws
  if (s.coresEarned >= SUPERNOVA_MIN_CORES / 5 || s.sing > 0) {
    const sg = singularitiesOnSupernova(s), slots = lawSlots(s);
    h += `<section><div class="sf-card ${sg > 0 ? 'hot' : ''}"><h3>Supernova</h3>
      <p>A deeper reset: cores, skills and the all-time stardust count go; you gain <b>singularities</b> (×1.5 production each) and the right to set <b>laws</b> that change how a run plays. Needs ${fmt(SUPERNOVA_MIN_CORES)} cores earned.</p>
      <div class="sf-row"><span class="sf-grow">Singularities now: <b>${s.sing}</b> · from a supernova: <b>${sg}</b></span><button class="sf-btn" data-act="supernova" ${sg > 0 ? '' : 'disabled'}>Go supernova</button></div></div>`;
    h += `<h3 style="margin-top:14px">Laws ${slots ? `(${nextLaws.length}/${slots} chosen for the next run)` : ''}</h3>`;
    if (!slots) h += '<p class="sf-locked">Laws open after your first supernova.</p>';
    for (const l of LAWS) {
      const open = lawUnlocked(s, l.id), on = nextLaws.includes(l.id), active = s.activeLaws.includes(l.id);
      h += `<div class="sf-card"><div class="sf-row"><b class="sf-grow">${esc(l.name)} ${active ? '· in force' : ''}</b>${slots && open ? `<button class="sf-btn small ${on ? '' : 'ghost'}" data-act="law" data-id="${l.id}">${on ? 'Chosen' : 'Choose'}</button>` : `<span class="sf-note">needs ${l.cost} singularit${l.cost > 1 ? 'ies' : 'y'}</span>`}</div><p>${esc(l.desc)}</p></div>`;
    }
    if (slots) h += '<p class="sf-note" style="padding:0">Chosen laws take effect from your next collapse.</p>';
    h += '</section>';
  }
  return h;
}
$('panel-prestige').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!b || (b as HTMLButtonElement).disabled) return;
  const act = b.dataset.act, id = b.dataset.id!;
  if (act === 'skill') { if (buySkill(s, id)) { sfx('power'); fxAt(b, '#7ee6ff'); } else sfx('bad'); }
  else if (act === 'collapse') confirmBox('Collapse the star?', `You will gain <b>${fmt(coresOnCollapse(s))}</b> cores. Stardust, generators, upgrades, garden plots and market goods reset, but the new run starts with <b>${fmt(Math.floor(Math.min(s.runEarned * CARRY_SHARE, GENERATORS[5].baseCost)))}</b> stardust of afterglow (1% of this run's earnings, up to ${fmt(GENERATORS[5].baseCost)}).`, 'Collapse', () => doCollapse({}));
  else if (act === 'challenge') { const c = CHALLENGES.find(x => x.id === id)!; confirmBox(`Start ${c.name}?`, `This collapses the star now (you gain <b>${fmt(coresOnCollapse(s))}</b> cores), then starts a run where: ${esc(c.desc)} Reach ${fmt(c.goal)} stardust to win <b>${esc(c.reward)}</b>.`, 'Start challenge', () => doCollapse({ challenge: id as ChallengeId })); }
  else if (act === 'abandon') { s.challenge = null; toast('Challenge abandoned', 'The run carries on with no restriction.'); }
  else if (act === 'supernova') confirmBox('Go supernova?', `You gain <b>${singularitiesOnSupernova(s)}</b> singularities. Cores, skills, the run and the all-time stardust count reset. Feats, challenge rewards and stats stay.`, 'Supernova', () => { const n = supernova(s, nextLaws); sfx('win'); toast('Supernova!', `+${n} singularities.`); afterReset(); });
  else if (act === 'law') { nextLaws = nextLaws.includes(id as LawId) ? nextLaws.filter(x => x !== id) : [...nextLaws, id as LawId].slice(-lawSlots(s)); sfx('click'); }
  R = rates(s); panelHtml = ''; renderPanel(true);
});
function doCollapse(opts: { challenge?: ChallengeId }) {
  const gain = collapse(s, { ...opts, laws: nextLaws });
  sfx('win'); toast('The star collapses', `+${fmt(gain)} cores. A new star kindles.`);
  afterReset();
}
function afterReset() { R = rates(s); refreshUpgrades(true); refreshGens(); panelHtml = ''; renderPanel(true); save(s); }

// ---------- Minigames ----------
let seedPick: SeedId = 'glowcap';
function gamesPanel() {
  let h = '<section><h3>Orbital garden</h3>';
  if (!gardenOpen(s)) h += '<p class="sf-locked">Build a Nebula Pump to open the garden.</p>';
  else {
    const gp = R.m.garden;
    h += `<p>Plant seeds in orbit. Ripe plants give passive bonuses; harvest them for a payout before they wither. ${plotCount(s)} plots (one more per 25 Nebula Pumps, up to 9). Harvests so far: <b>${s.garden.harvests}</b>.</p><div class="sf-seeds">`;
    for (const sd of SEEDS) h += `<button data-act="seed" data-id="${sd.id}" class="${seedPick === sd.id ? 'on' : ''}" ${seedUnlocked(s, sd.id) ? '' : 'disabled'} data-tip="text" data-text="${esc(`<h4>${sd.icon} ${sd.name}</h4>Grows in ${fmtTime(sd.grow / (1 + gp / 100))}. Costs ${sd.cost} s of production; harvest pays ${sd.harvest} s. While ripe: ${sd.passive}.${seedUnlocked(s, sd.id) ? '' : ` Unlocks after ${sd.unlockHarvests} harvests.`}`)}">${sd.icon} ${sd.name}</button>`;
    h += '</div><div class="sf-plots">';
    for (let i = 0; i < plotCount(s); i++) {
      const p = s.garden.plots[i], st = p ? plotState(s, i, gp) : 'empty';
      const sd = p?.seed ? SEEDS.find(x => x.id === p.seed)! : null;
      if (!sd) { h += `<button class="sf-plot" data-act="plant" data-i="${i}"><span><span class="ic">+</span>Plant ${SEEDS.find(x => x.id === seedPick)!.name}<br>${fmt(seedCost(s, seedPick))}</span></button>`; continue; }
      const grow = sd.grow / (1 + gp / 100), age = s.t - p.planted;
      const label = st === 'growing' ? `${Math.floor((age / grow) * 100)}%` : st === 'mature' ? `Harvest<br>+${fmt(sd.harvest * R.dpsNoBuff)}` : 'Withered<br>clear';
      h += `<button class="sf-plot ${st}" data-act="harvest" data-i="${i}"><span><span class="ic">${st === 'withered' ? '✕' : sd.icon}</span>${sd.name}<br>${label}</span></button>`;
    }
    h += '</div>';
  }
  h += '</section><section><h3>Resource market</h3>';
  if (!marketOpen(s)) h += '<p class="sf-locked">Build a Comet Net to open the market.</p>';
  else {
    const cap = marketCap(s);
    h += `<p>Prices move every minute and are quoted in seconds of your production, so goods keep their worth as you grow. Storage: ${cap} of each good (${10 + R.m.marketSlots} per Comet Net). Profit so far: <b>${fmt(s.market.profit)}</b>.</p>
      <table class="sf-table"><tr><th>Good</th><th>Price</th><th>Held</th><th></th></tr>`;
    for (const g of GOODS) {
      const held = s.market.held[g.id], avg = held ? s.market.paid[g.id] / held : 0, unit = unitPrice(s, g.id), tr = s.market.trend[g.id];
      h += `<tr><td>${esc(g.name)}</td><td class="${tr > 0.002 ? 'up' : tr < -0.002 ? 'down' : ''}">${fmt(unit)} ${tr > 0.002 ? '▲' : tr < -0.002 ? '▼' : ''}<br><span class="sf-note" style="padding:0">${s.market.price[g.id].toFixed(1)} s</span></td>
        <td>${held}${held ? `<br><span class="sf-note" style="padding:0">paid ${fmt(avg)}</span>` : ''}</td>
        <td style="text-align:right;white-space:nowrap"><button class="sf-btn small" data-act="mbuy" data-id="${g.id}" data-n="10">Buy 10</button> <button class="sf-btn small" data-act="mbuy" data-id="${g.id}" data-n="${cap}">Max</button><br><button class="sf-btn small ghost" data-act="msell" data-id="${g.id}" data-n="10" ${held ? '' : 'disabled'}>Sell 10</button> <button class="sf-btn small ghost" data-act="msell" data-id="${g.id}" data-n="${held}" ${held ? '' : 'disabled'}>All</button></td></tr>`;
    }
    h += '</table>';
  }
  h += '</section><section><h3>Solar flares</h3>';
  if (!flaresOpen(s)) h += '<p class="sf-locked">Build a Solar Lens to channel solar flares.</p>';
  else {
    const mx = maxMana(s);
    h += `<p>Magnetism ${s.mana.toFixed(1)} / ${mx.toFixed(1)}, refilling in about ${fmtTime((mx - s.mana) / (mx / 300))}. Every flare has a 10% chance to backfire.</p><div class="sf-mana"><i style="width:${(s.mana / mx * 100).toFixed(1)}%"></i></div>`;
    for (const f of FLARES) {
      const cost = flareCost(s, f.id);
      h += `<div class="sf-card"><div class="sf-row"><b class="sf-grow">${esc(f.name)}</b><button class="sf-btn small" data-act="flare" data-id="${f.id}" ${s.mana >= cost ? '' : 'disabled'}>Cast · ${cost.toFixed(1)}</button></div><p>${esc(f.desc)} <span class="sf-note" style="padding:0">Backfire: ${esc(f.backfire)}</span></p></div>`;
    }
    h += `<p class="sf-note" style="padding:0">Flares cast: ${s.flaresCast}</p>`;
  }
  return h + '</section>';
}
$('panel-games').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-act]');
  if (!b || (b as HTMLButtonElement).disabled) return;
  const act = b.dataset.act, id = b.dataset.id!;
  if (act === 'seed') { seedPick = id as SeedId; sfx('click'); }
  else if (act === 'plant') { if (plant(s, Number(b.dataset.i), seedPick)) sfx('pop'); else { sfx('bad'); toast('Garden', `Not enough stardust for a ${SEEDS.find(x => x.id === seedPick)!.name}.`); } }
  else if (act === 'harvest') { const got = harvest(s, Number(b.dataset.i)); if (got > 0) { sfx('coin'); fxAt(b, '#8ff0b0', `+${fmt(got)}`); } else sfx('click'); }
  else if (act === 'mbuy') { if (marketBuy(s, id as GoodId, Number(b.dataset.n))) sfx('buy'); else sfx('bad'); }
  else if (act === 'msell') { const v = marketSell(s, id as GoodId, Number(b.dataset.n)); if (v) { sfx('coin'); fxAt(b, '#ffd796', `+${fmt(v)}`); } }
  else if (act === 'flare') { const ev = castFlare(s, id as FlareId); if (ev?.k === 'flare') { sfx(ev.ok ? 'power' : 'bad'); fxAt(b, ev.ok ? '#7ee6ff' : '#ff8a8a'); } }
  R = rates(s); panelHtml = ''; renderPanel(true);
});

// ---------- Stats ----------
function statsPanel() {
  const rows: [string, string][] = [
    ['Stardust this run', fmt(s.runEarned)], ['Stardust, all time', fmt(s.allEarned)], ['Production now', `${fmt(R.dps)}/s`], ['Best production', `${fmt(s.stats.bestDps)}/s`],
    ['Per click', fmt(R.click)], ['Clicks (this run / all)', `${s.runClicks.toLocaleString('en-US')} / ${s.clicks.toLocaleString('en-US')}`], ['Stardust from clicks', fmt(s.clickEarned)],
    ['Comets caught', String(s.comets)], ['Best combo', `${s.bestCombo} buffs`], ['Upgrades owned', String(Object.keys(s.upg).length)], ['Feats', `${achCount(s)} / ${ACH_TOTAL}`],
    ['Collapses', String(s.collapses)], ['Cores earned', fmt(s.coresEarned)], ['Fastest collapse', s.stats.fastestCollapse ? fmtTime(s.stats.fastestCollapse) : '—'],
    ['Singularities', String(s.sing)], ['Challenges done', `${Object.keys(s.done).length} / ${CHALLENGES.length}`], ['Leeches popped', String(s.leechesPopped)],
    ['This run', fmtTime(s.t - s.runStart)], ['Time played', fmtTime(s.stats.playTime)], ['Earned while away', fmt(s.stats.offlineEarned)],
    ['Offline earnings', `${Math.min(100, R.m.offlineRate)}% for up to ${R.m.offlineCap} h`],
  ];
  let h = `<section class="sf-stats"><h3>Statistics</h3><dl>${rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join('')}</dl></section><section><h3>Where production comes from</h3>`;
  const total = R.perGen.reduce((a, b) => a + b, 0) || 1;
  GENERATORS.forEach((g, i) => { if (s.gens[i]) h += `<div class="sf-share"><span>${g.icon}</span><div class="sf-bar"><i style="width:${(R.perGen[i] / total * 100).toFixed(1)}%"></i></div><span>${pct(R.perGen[i] / total * 100)}</span></div>`; });
  h += `<p class="sf-note" style="padding:0;margin-top:10px">Permanent multiplier ×${fmt(R.global)} · buffs ×${R.buff.toFixed(2)}${R.drain ? ` · leeches take ${fmt(R.drain)}/s` : ''}</p></section>`;
  return h;
}

// ---------- Settings ----------
function settingsPanel() {
  const st = s.settings, muted = Sfx()?.muted ?? !st.sound;
  const tog = (key: string, on: boolean) => `<button class="sf-toggle" data-set="${key}" aria-pressed="${on}"></button>`;
  return `<section><h3>Settings</h3>
    <div class="sf-field">Sound ${tog('sound', !muted)}</div>
    <div class="sf-field">Reduced motion ${tog('reducedMotion', st.reducedMotion)}</div>
    <div class="sf-field">Particles and floating numbers ${tog('particles', st.particles)}</div>
    <div class="sf-field">Numbers <select id="numStyle"><option value="short" ${st.numbers === 'short' ? 'selected' : ''}>Short (1.23 Qa)</option><option value="long" ${st.numbers === 'long' ? 'selected' : ''}>Words (1.23 quadrillion)</option><option value="sci" ${st.numbers === 'sci' ? 'selected' : ''}>Scientific (1.23e15)</option></select></div>
  </section><section><h3>Saves</h3>
    <p>The game saves itself every 30 seconds and when you leave the page. While you're away you earn ${Math.min(100, R.m.offlineRate)}% of production for up to ${R.m.offlineCap} hours.</p>
    <div class="sf-row"><button class="sf-btn small" id="saveBtn">Save now</button><button class="sf-btn small" id="exportBtn">Export</button><button class="sf-btn small" id="importBtn">Import</button></div>
    <textarea id="saveText" placeholder="Export puts a save code here. Paste a code and press Import to load it." spellcheck="false"></textarea>
    <div class="sf-row" style="margin-top:14px"><button class="sf-btn small danger" id="wipeBtn">Erase everything…</button></div>
  </section>`;
}
function bindSettings() {
  for (const b of $('panel-settings').querySelectorAll<HTMLButtonElement>('[data-set]')) b.addEventListener('click', () => {
    const key = b.dataset.set!, on = b.getAttribute('aria-pressed') !== 'true';
    if (key === 'sound') { s.settings.sound = on; Sfx()?.setMuted(!on); }
    else (s.settings as unknown as Record<string, boolean>)[key] = on;
    applySettings(); panelHtml = ''; renderPanel(true);
  });
  $('numStyle').addEventListener('change', e => { s.settings.numbers = (e.target as HTMLSelectElement).value as State['settings']['numbers']; panelHtml = ''; renderPanel(true); refreshGens(); });
  $('saveBtn').addEventListener('click', () => { save(s); toast('Saved', 'Your foundry is safe.'); });
  $('exportBtn').addEventListener('click', () => { const t = $<HTMLTextAreaElement>('saveText'); t.value = exportCode(s); t.select(); (navigator.clipboard?.writeText(t.value) ?? Promise.reject()).then(() => toast('Exported', 'The code is copied and shown below.'), () => toast('Exported', 'Copy the code below.')); });
  $('importBtn').addEventListener('click', () => {
    const code = $<HTMLTextAreaElement>('saveText').value;
    try { const ns = importCode(code); confirmBox('Load this save?', 'Your current game will be replaced.', 'Load', () => { s = ns; s.savedAt = Date.now(); afterLoad(); toast('Loaded', 'Save imported.'); }); }
    catch (err) { toast('Import failed', (err as Error).message); }
  });
  $('wipeBtn').addEventListener('click', () => confirmBox('Erase everything?', 'This deletes your Starforge save on this device, including feats and cores. It cannot be undone.', 'Erase', () => { localStorage.removeItem(SAVE_KEY); s = newState(); afterLoad(); toast('Erased', 'A new star is born.'); }));
}
function applySettings() {
  fx.calm = s.settings.reducedMotion; fx.particles = s.settings.particles;
  document.body.classList.toggle('calm', s.settings.reducedMotion);
}
function afterLoad() { nextLaws = [...s.activeLaws]; lastWall = Date.now(); applySettings(); afterReset(); }

// ---------- Comets and leeches on screen ----------
const cometEl = document.createElement('button');
cometEl.className = 'sf-comet'; cometEl.setAttribute('aria-label', 'Catch the comet'); cometEl.hidden = true;
$('cometLayer').append(cometEl);
cometEl.addEventListener('click', e => {
  const ev = catchComet(s);
  if (!ev) return;
  sfx('power');
  fx.sparkle(e.clientX, e.clientY, '#ffd796', 36);
  if (ev.k === 'comet') fx.float(e.clientX, e.clientY - 20, ev.amount ? `${ev.text}${fmt(ev.amount)}` : ev.text, '#ffe9c2', 18);
});
function drawComet() {
  const c = s.comet;
  cometEl.hidden = !c;
  if (!c) return;
  cometEl.style.left = `${Math.max(0.03, Math.min(0.97, c.x)) * innerWidth}px`;
  cometEl.style.top = `${Math.max(0.08, Math.min(0.95, c.y)) * innerHeight}px`;
  cometEl.classList.toggle('l', c.vx > 0); cometEl.classList.toggle('r', c.vx <= 0);
  cometEl.classList.toggle('fading', c.until - s.t < 3);
}
let leechKey = '';
$('leeches').addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('.sf-leech');
  if (!b) return;
  const got = popLeech(s, Number(b.dataset.id));
  if (got >= 0) { sfx('kill'); const r = b.getBoundingClientRect(); fx.sparkle(r.left + 17, r.top + 17, '#c77dff', 30); fx.float(r.left + 17, r.top, `+${fmt(got)}`, '#e0b3ff', 17); }
});
function drawLeeches() {
  const key = s.leeches.map(l => l.id).join(',');
  const box = $('leeches');
  if (key !== leechKey) {
    leechKey = key;
    box.innerHTML = s.leeches.map(l => `<button class="sf-leech ${l.golden ? 'golden' : ''}" data-id="${l.id}" style="left:${l.x * 100}%;top:${l.y * 100}%" aria-label="Pop the void leech" data-tip="text"></button>`).join('');
  }
  for (const el of box.children as HTMLCollectionOf<HTMLElement>) {
    const l = s.leeches.find(x => x.id === Number(el.dataset.id));
    if (l) el.dataset.text = `<h4>${l.golden ? 'Golden void leech' : 'Void leech'}</h4>It drains ${s.t < s.lullUntil ? 'nothing while lulled' : 'part of your production'}. Pop it to get back what it took, and more.<div class="k"><span>Stored</span><span class="good">${fmt(l.drained)}</span></div>`;
  }
}

// ---------- Top of the star column ----------
function drawBank() {
  $('dust').textContent = fmt(s.dust);
  $('dps').textContent = fmt(R.dps);
  document.title = `${fmt(s.dust)} stardust · Starforge`;
}
let buffKey = '';
function drawBuffs() {
  const html = s.buffs.map(b => {
    const left = Math.max(0, b.until - s.t);
    return `<span class="sf-buff ${b.mult < 1 ? 'bad' : ''}" data-tip="text" data-text="${esc(`<h4>${b.name}</h4>${b.kind === 'click' ? 'Clicks' : b.kind === 'gen' ? 'One generator' : 'Production'} ×${b.mult.toFixed(2)} · ${Math.ceil(left)} s left`)}">${esc(b.name)} · ${Math.ceil(left)}s<i style="width:${(left / b.total * 100).toFixed(1)}%"></i></span>`;
  }).join('') + (R.combo > 1 ? `<span class="sf-buff sf-combo">Combo ×${R.combo} (+${(R.combo - 1) * 10}%)</span>` : '') + (s.t < s.lullUntil ? `<span class="sf-buff sf-combo">Lull · ${Math.ceil(s.lullUntil - s.t)}s</span>` : '');
  if (html !== buffKey) { buffKey = html; $('buffs').innerHTML = html; }
}
function drawRunInfo() {
  const gain = coresOnCollapse(s);
  let h = '';
  if (s.challenge) { const c = CHALLENGES.find(x => x.id === s.challenge)!; h += `<div class="chal">Challenge: ${esc(c.name)} · ${pct(Math.min(100, s.runEarned / c.goal * 100))} of the goal</div>`; }
  if (s.activeLaws.length) h += `<div>Laws: ${s.activeLaws.map(l => LAWS.find(x => x.id === l)!.name.replace('Law of ', '')).join(', ')}</div>`;
  if (gain > 0) h += `<div>Collapsing now would give <b>${fmt(gain)}</b> core${gain > 1 ? 's' : ''}</div>`;
  else if (s.allEarned > 1e9 || s.collapses) h += `<div>Next core at ${fmt(nextCoreAt(s))} stardust gathered</div>`;
  if (s.leeches.length) h += `<div>${s.leeches.length} void leech${s.leeches.length > 1 ? 'es' : ''} draining ${fmt(R.drain)}/s · click to pop</div>`;
  if ($('runInfo').innerHTML !== h) $('runInfo').innerHTML = h;
  ($('starBtn') as HTMLButtonElement).disabled = R.click <= 0;
}

// ---------- Toasts and dialogs ----------
function toast(title: string, body: string, cls = '') {
  const t = document.createElement('div');
  t.className = `sf-toast ${cls}`;
  t.innerHTML = `<b>${esc(title)}</b>${esc(body)}`;
  $('toasts').append(t);
  while ($('toasts').children.length > 4) $('toasts').firstElementChild!.remove();
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 500); }, 4200);
}
function confirmBox(title: string, html: string, ok: string, then: () => void) {
  const d = $<HTMLDialogElement>('modal');
  d.innerHTML = `<h2>${esc(title)}</h2><p>${html}</p><div class="sf-row"><button class="sf-btn ghost" value="no">Cancel</button><button class="sf-btn" value="yes">${esc(ok)}</button></div>`;
  for (const b of d.querySelectorAll('button')) b.addEventListener('click', () => { d.close(); if (b.value === 'yes') then(); });
  d.showModal();
}
function welcomeBack(r: { seconds: number; earned: number }) {
  if (r.seconds < 60) return;
  const d = $<HTMLDialogElement>('modal');
  d.innerHTML = `<h2>Welcome back</h2><p>You were away for <b>${fmtTime(r.seconds)}</b>${r.seconds >= R.m.offlineCap * 3600 ? ' (the most that counts)' : ''}. Your foundry kept working at ${Math.min(100, R.m.offlineRate)}% and gathered <b>${fmt(r.earned)}</b> stardust.</p><div class="sf-row"><button class="sf-btn" value="ok">Back to the star</button></div>`;
  d.querySelector('button')!.addEventListener('click', () => d.close());
  if (!d.open) d.showModal();
}
function fxAt(el: HTMLElement, colour: string, text?: string) {
  const r = el.getBoundingClientRect();
  fx.sparkle(r.left + r.width / 2, r.top + r.height / 2, colour, 20);
  if (text) fx.float(r.left + r.width / 2, r.top, text, colour, 16);
}
function drainEvents() {
  for (const e of events.splice(0)) {
    if (e.k === 'ach') { toast('Feat unlocked', `${e.def.name}: ${e.def.desc} (+1% production)`); sfx('good'); }
    else if (e.k === 'comet') toast(COMET_EFFECTS.find(x => x.id === e.kind)?.name ?? 'Comet', e.amount ? `+${fmt(e.amount)} stardust` : e.text.replace(/^[^!]*! /, ''));
    else if (e.k === 'challenge') { toast('Challenge complete!', `${CHALLENGES.find(c => c.id === e.id)!.name}: ${CHALLENGES.find(c => c.id === e.id)!.reward}, for good.`, 'cyan'); sfx('win'); }
    else if (e.k === 'flare') toast(FLARES.find(f => f.id === e.id)!.name, e.text.replace(/\+(\d+)/, (_, n) => `+${fmt(Number(n))}`), e.ok ? 'cyan' : '');
    else if (e.k === 'leech') toast(e.golden ? 'Golden leech popped!' : 'Leech popped', `It paid back ${fmt(e.amount)} stardust.`, 'cyan');
    else if (e.k === 'harvest') toast('Harvest', `${SEEDS.find(x => x.id === e.seed)!.name}: +${fmt(e.amount)}`);
  }
}

// ---------- Main loop ----------
let lastFrame = performance.now(), slow = 0, lastSlow = 0;
function frame(now: number) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.1, (now - lastFrame) / 1000); lastFrame = now;
  pump();
  R = rates(s);
  drawBank(); drawComet();
  const heat = Math.min(1, Math.log10(Math.max(1, R.buff)) / 1.2);
  fx.draw(now / 1000, dt, s.gens, heat, s.leeches.length > 0 && s.t >= s.lullUntil);
  if (now - lastSlow > 250) {
    lastSlow = now; slow++;
    refreshGens(); refreshUpgrades(); drawBuffs(); drawRunInfo(); drawLeeches(); drainEvents();
    if (slow % 2 === 0) renderPanel();
    if (tipEl && !tip.hidden && document.contains(tipEl)) showTip(tipEl); else if (tipEl && !document.contains(tipEl)) hideTip();
  }
}

// ---------- Boot ----------
buildGens();
applySettings();
if (Sfx() && !s.settings.sound) Sfx()!.setMuted(true);
const away = applyOffline(s);
R = rates(s);
refreshGens(); refreshUpgrades(true);
welcomeBack(away);
requestAnimationFrame(frame);
setInterval(pump, 1000);                    // keeps time moving while the tab is in the background
setInterval(() => save(s), 30_000);
document.addEventListener('visibilitychange', () => { if (document.hidden) save(s); else pump(); });
addEventListener('pagehide', () => save(s));
addEventListener('resize', () => fx.resize());
(window as unknown as { __starforge: unknown }).__starforge = { get s() { return s; }, set s(v: State) { s = v; }, step, advance, rates: () => rates(s), mods: () => mods(s), genPrice };
void genPrice;
