// Crumb Clicker — idle clicker game logic
(() => {
  'use strict';
  const SAVE_KEY = 'arcadeshelf.clicker.v1';
  const PRICE_GROWTH = 1.15;

  const BUILDINGS = [
    { id: 'spatula',    name: 'Spatula',            icon: '🥄', base: 15,    cps: 0.1,   desc: 'Flips out a crumb every ten seconds.' },
    { id: 'apprentice', name: "Baker's Apprentice", icon: '🧑‍🍳', base: 100,  cps: 1,     desc: 'Eager, slightly floury.' },
    { id: 'oven',       name: 'Brick Oven',         icon: '🔥', base: 1100,  cps: 8,     desc: 'Bakes around the clock.' },
    { id: 'bakery',     name: 'Corner Bakery',      icon: '🏪', base: 12000, cps: 47,    desc: 'A whole shop full of bakers.' },
    { id: 'mill',       name: 'Flour Mill',         icon: '🌾', base: 130000, cps: 260,  desc: 'Grinds grain into pure potential.' },
    { id: 'works',      name: 'Biscuit Works',      icon: '🏭', base: 1.4e6, cps: 1400,  desc: 'Industrial-scale crunch.' },
    { id: 'fleet',      name: 'Delivery Fleet',     icon: '🚚', base: 2e7,   cps: 7800,  desc: 'Brings biscuits to the hungry masses.' },
    { id: 'orbital',    name: 'Orbital Oven',       icon: '🛰️', base: 3.3e8, cps: 44000, desc: 'Bakes with raw sunlight, in orbit.' },
    { id: 'portal',     name: 'Dough Portal',       icon: '🌀', base: 5.1e9, cps: 260000, desc: 'Pulls dough from a sweeter dimension.' },
    { id: 'lab',        name: 'Flavour Lab',        icon: '🧪', base: 7.5e10, cps: 1.6e6, desc: 'Synthesises crumbs from pure flavour.' },
    { id: 'clock',      name: 'Time Oven',          icon: '⏳', base: 1e12,  cps: 1e7,   desc: 'Bakes tomorrow\'s biscuits today.' },
    { id: 'galaxy',     name: 'Biscuit Galaxy',     icon: '🌌', base: 1.4e13, cps: 6.5e7, desc: 'A spiral arm made entirely of shortbread.' },
  ];

  // Upgrades are generated: each building doubles at 1/5/25/50/100 owned, plus click upgrades.
  const UPGRADES = [];
  const TIER_OWNED = [1, 5, 25, 50, 100];
  const TIER_COST = [10, 50, 500, 5000, 50000];
  BUILDINGS.forEach(b => {
    TIER_OWNED.forEach((own, t) => {
      UPGRADES.push({
        id: `${b.id}-${t}`, icon: b.icon, name: `${b.name} Mk ${t + 2}`,
        desc: `${b.name}s are twice as productive.`, cost: b.base * TIER_COST[t],
        unlock: s => s.owned[b.id] >= own, apply: m => { m.b[b.id] *= 2; },
      });
    });
  });
  const CLICK_TIERS = [
    { cost: 100, need: 1, mul: 2 }, { cost: 500, need: 1, mul: 2 }, { cost: 10000, need: 10, mul: 2 },
  ];
  CLICK_TIERS.forEach((c, i) => UPGRADES.push({
    id: `click-${i}`, icon: '👆', name: `Strong Fingers ${i + 1}`, desc: 'Clicking bakes twice as much.',
    cost: c.cost, unlock: s => s.owned.spatula >= c.need, apply: m => { m.click *= c.mul; },
  }));
  [5e4, 5e6, 5e8, 5e10].forEach((cost, i) => UPGRADES.push({
    id: `pct-${i}`, icon: '✨', name: `Golden Touch ${i + 1}`, desc: 'Each click also bakes +1% of your crumbs per second.',
    cost, unlock: s => s.total >= cost / 5, apply: m => { m.clickPct += 0.01; },
  }));
  [1e6, 1e9, 1e12].forEach((cost, i) => UPGRADES.push({
    id: `all-${i}`, icon: '🍯', name: `Secret Recipe ${i + 1}`, desc: 'All production +50%.',
    cost, unlock: s => s.total >= cost / 4, apply: m => { m.all *= 1.5; },
  }));
  UPGRADES.sort((a, b) => a.cost - b.cost);

  let state = freshState();
  let buyAmount = 1;
  let mods = computeMods();
  let buff = null; // { mult, until, label }
  let ovenBuff = null; // from the test-kitchen minigame
  let sellMode = false;

  function freshState() {
    const owned = {};
    BUILDINGS.forEach(b => (owned[b.id] = 0));
    return { crumbs: 0, total: 0, clicks: 0, owned, upgrades: [], lastSave: Date.now(), started: Date.now(), goldens: 0, achievements: [], heirlooms: 0, lifetime: 0, rebakes: 0 };
  }

  function computeMods() {
    const m = { b: {}, click: 1, clickPct: 0, all: 1 };
    BUILDINGS.forEach(b => (m.b[b.id] = 1));
    UPGRADES.forEach(u => { if (state.upgrades.includes(u.id)) u.apply(m); });
    return m;
  }

  function baseCps() {
    let total = 0;
    BUILDINGS.forEach(b => { total += state.owned[b.id] * b.cps * mods.b[b.id] * (buff && buff.building === b.id && performance.now() < buff.until ? buff.bMult : 1); });
    return total * mods.all * prestigeMult() * achMult();
  }
  const buffMult = () => (buff && performance.now() < buff.until ? buff.mult : 1) * (ovenBuff && performance.now() < ovenBuff.until ? ovenBuff.mult : 1);
  const cps = () => baseCps() * buffMult();
  const perClick = () => (mods.click + baseCps() * mods.clickPct) * (buff && buff.clickMult && performance.now() < buff.until ? buff.clickMult : 1);

  // ---------- Prestige & achievements ----------
  const prestigeMult = () => 1 + (state.heirlooms || 0) * 0.02;
  const achMult = () => 1 + (state.achievements || []).length * 0.01;
  // Heirloom recipes earned from everything baked across all runs (cube-root curve, so each one costs more).
  const heirloomsFor = lifetime => Math.floor(Math.cbrt(lifetime / 1e9));
  const ACH = [];
  [1, 100, 1e4, 1e6, 1e8, 1e10, 1e12, 1e14].forEach(n => ACH.push({ id: 'bake-' + n, name: `Baked ${n.toLocaleString('en-US')} crumbs`, test: s => s.total >= n }));
  [10, 100, 1000, 5000].forEach(n => ACH.push({ id: 'click-' + n, name: `${n.toLocaleString('en-US')} clicks`, test: s => s.clicks >= n }));
  [1, 10].forEach(n => ACH.push({ id: 'bake-' + n, name: n > 1 ? `${n} perfect test bakes` : 'First perfect test bake', test: s => (s.perfectBakes || 0) >= n }));
  ACH.push({ id: 'sell-1', name: 'Sold a helper', test: s => (s.sold || 0) >= 1 });
  [1, 10, 50].forEach(n => ACH.push({ id: 'gold-' + n, name: `Caught ${n} golden crumb${n > 1 ? 's' : ''}`, test: s => s.goldens >= n }));
  BUILDINGS.forEach(b => [1, 50, 100].forEach(n => ACH.push({ id: `own-${b.id}-${n}`, name: `${n} × ${b.name}`, test: s => s.owned[b.id] >= n })));
  ACH.push({ id: 'rebake-1', name: 'Started over, wiser', test: s => s.rebakes >= 1 });
  function checkAchievements() {
    for (const a of ACH) if (!state.achievements.includes(a.id) && a.test(state)) {
      state.achievements.push(a.id);
      toast(`🏆 Achievement: ${a.name} (+1% production)`); Sfx.play('win');
    }
  }

  function priceOf(b, count = 1) {
    const owned = state.owned[b.id];
    // Sum of a geometric series: base * g^owned * (g^count - 1)/(g - 1)
    return Math.ceil(b.base * Math.pow(PRICE_GROWTH, owned) * (Math.pow(PRICE_GROWTH, count) - 1) / (PRICE_GROWTH - 1));
  }

  // ---------- Number formatting ----------
  const NAMES = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion', 'sextillion', 'septillion'];
  function fmt(n, decimals = 0) {
    if (!isFinite(n)) return '∞';
    if (n < 1e6) return n < 10 && decimals ? n.toFixed(1) : Math.floor(n).toLocaleString('en-US');
    const tier = Math.min(Math.floor(Math.log10(n) / 3), NAMES.length - 1);
    return (n / Math.pow(1000, tier)).toFixed(3) + ' ' + NAMES[tier];
  }

  // ---------- DOM ----------
  const $ = id => document.getElementById(id);
  const crumbEl = $('crumbCount'), cpsEl = $('cpsLabel'), buildingsEl = $('buildings'), upgradesEl = $('upgrades');
  const biscuit = $('biscuit'), wrap = $('biscuitWrap'), golden = $('golden'), buffEl = $('buffLabel'), statsEl = $('stats');
  let tooltip = null;

  function toast(msg) {
    const t = $('toast'); t.textContent = msg; t.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), 2600);
  }

  function floatText(text, x, y) {
    const el = document.createElement('div');
    el.className = 'float-num'; el.textContent = text;
    el.style.left = x + 'px'; el.style.top = y + 'px';
    wrap.appendChild(el);
    setTimeout(() => el.remove(), 1000);
  }

  biscuit.addEventListener('click', e => {
    const gain = perClick();
    state.crumbs += gain; state.total += gain; state.lifetime = (state.lifetime || 0) + gain; state.clicks++;
    Sfx.play('pop');
    const r = wrap.getBoundingClientRect();
    crumbBurst((e.clientX || r.left + r.width / 2) - r.left, (e.clientY || r.top + r.height / 2) - r.top);
    const x = (e.clientX || r.left + r.width / 2) - r.left - 10 + (Math.random() * 20 - 10);
    const y = (e.clientY || r.top + r.height / 2) - r.top - 20;
    floatText('+' + fmt(gain, 1), x, y);
    render();
  });

  function crumbBurst(x, y) {
    for (let i = 0; i < 4; i++) {
      const p = document.createElement('span');
      p.className = 'crumb-bit';
      const a = Math.random() * Math.PI * 2, d = 30 + Math.random() * 50;
      p.style.left = x + 'px'; p.style.top = y + 'px';
      p.style.setProperty('--dx', Math.cos(a) * d + 'px'); p.style.setProperty('--dy', Math.sin(a) * d + 60 + 'px');
      wrap.appendChild(p);
      setTimeout(() => p.remove(), 800);
    }
  }

  // Building list is built once; prices/affordability are refreshed each frame.
  const buildingButtons = {};
  BUILDINGS.forEach(b => {
    const btn = document.createElement('button');
    btn.className = 'building';
    btn.innerHTML = `<div class="icon">${b.icon}</div>
      <div><div class="name">${b.name}</div><div class="price"></div><div class="desc">${b.desc}</div></div>
      <div class="owned">0</div>`;
    btn.addEventListener('click', () => buyBuilding(b));
    btn.addEventListener('mouseenter', e => showTip(e, () => {
      const each = b.cps * mods.b[b.id] * mods.all;
      return `<b>${b.name}</b><br>Each bakes ${fmt(each, 1)}/s.<br>${state.owned[b.id]} owned → ${fmt(each * state.owned[b.id], 1)}/s total.`;
    }));
    btn.addEventListener('mouseleave', hideTip);
    buildingsEl.appendChild(btn);
    buildingButtons[b.id] = btn;
  });

  // Selling refunds 25% of what the most recent copies cost.
  function sellValue(b, count) {
    const n = Math.min(count, state.owned[b.id]);
    if (n <= 0) return 0;
    const g = PRICE_GROWTH, owned = state.owned[b.id];
    return Math.floor(0.25 * b.base * Math.pow(g, owned - n) * (Math.pow(g, n) - 1) / (g - 1));
  }
  function buyBuilding(b) {
    if (sellMode) {
      const n = Math.min(buyAmount, state.owned[b.id]);
      if (n <= 0) return;
      const v = sellValue(b, n);
      state.owned[b.id] -= n; state.crumbs += v; state.sold = (state.sold || 0) + n;
      Sfx.play('coin'); render(); return;
    }
    const cost = priceOf(b, buyAmount);
    if (state.crumbs < cost) return;
    state.crumbs -= cost;
    state.owned[b.id] += buyAmount;
    Sfx.play('buy');
    renderUpgrades();
    render();
  }

  $('sellToggle').addEventListener('click', e => {
    sellMode = !sellMode; e.currentTarget.classList.toggle('active', sellMode);
    e.currentTarget.textContent = sellMode ? 'Selling' : 'Sell';
    $('buildings').classList.toggle('selling', sellMode); render();
  });
  document.querySelectorAll('.buy-amount .btn[data-amt]').forEach(btn => btn.addEventListener('click', () => {
    document.querySelectorAll('.buy-amount .btn[data-amt]').forEach(x => x.classList.remove('active'));
    btn.classList.add('active');
    buyAmount = +btn.dataset.amt;
    render();
  }));

  let visibleUpgradeIds = '';
  function availableUpgrades() {
    return UPGRADES.filter(u => !state.upgrades.includes(u.id) && u.unlock(state));
  }
  function renderUpgrades() {
    const list = availableUpgrades();
    const ids = list.map(u => u.id).join(',');
    if (ids === visibleUpgradeIds) return;
    visibleUpgradeIds = ids;
    upgradesEl.innerHTML = '';
    if (!list.length) { upgradesEl.innerHTML = '<span class="empty">Buy helpers to unlock upgrades.</span>'; return; }
    list.forEach(u => {
      const btn = document.createElement('button');
      btn.className = 'upgrade'; btn.textContent = u.icon; btn.dataset.id = u.id;
      btn.setAttribute('aria-label', `${u.name}: ${u.desc} Costs ${fmt(u.cost)}`);
      btn.addEventListener('click', () => {
        if (state.crumbs < u.cost) return;
        state.crumbs -= u.cost; state.upgrades.push(u.id); Sfx.play('coin');
        mods = computeMods(); hideTip(); renderUpgrades(); render();
        toast(`Upgrade bought: ${u.name}`);
      });
      btn.addEventListener('mouseenter', e => showTip(e, () => `<b>${u.name}</b><br>${u.desc}<br>Cost: <span style="color:var(--accent)">${fmt(u.cost)}</span>`));
      btn.addEventListener('mouseleave', hideTip);
      upgradesEl.appendChild(btn);
    });
  }

  function showTip(e, htmlFn) {
    hideTip();
    tooltip = document.createElement('div');
    tooltip.className = 'tooltip';
    tooltip.innerHTML = htmlFn();
    document.body.appendChild(tooltip);
    const r = e.currentTarget.getBoundingClientRect();
    tooltip.style.left = Math.max(8, r.left - 270) + 'px';
    tooltip.style.top = r.top + 'px';
  }
  function hideTip() { if (tooltip) { tooltip.remove(); tooltip = null; } }

  function render() {
    crumbEl.textContent = fmt(state.crumbs) + ' crumbs';
    cpsEl.textContent = 'per second: ' + fmt(cps(), 1);
    document.title = fmt(state.crumbs) + ' crumbs · Crumb Clicker';
    let prevOwned = true;
    BUILDINGS.forEach(b => {
      const btn = buildingButtons[b.id];
      const cost = sellMode ? sellValue(b, buyAmount) : priceOf(b, buyAmount);
      const can = sellMode ? state.owned[b.id] > 0 : state.crumbs >= cost;
      btn.disabled = !can;
      btn.classList.toggle('afford', can);
      // Hide names of buildings far beyond reach, like a teaser.
      btn.classList.toggle('locked', !prevOwned && state.owned[b.id] === 0 && state.total < b.base);
      btn.querySelector('.price').textContent = (sellMode ? 'Sell for ' : '') + (buyAmount > 1 ? `×${buyAmount}: ` : '') + fmt(cost);
      btn.querySelector('.price').classList.toggle('no', !can);
      btn.querySelector('.owned').textContent = state.owned[b.id];
      prevOwned = state.owned[b.id] > 0 || state.total >= b.base;
    });
    upgradesEl.querySelectorAll('.upgrade').forEach(btn => {
      const u = UPGRADES.find(x => x.id === btn.dataset.id);
      btn.classList.toggle('afford', state.crumbs >= u.cost);
      btn.disabled = state.crumbs < u.cost;
    });
    if (buff && performance.now() < buff.until) {
      buffEl.textContent = `${buff.label} — ${Math.ceil((buff.until - performance.now()) / 1000)}s`;
    } else { buff = null; buffEl.textContent = ''; }
    const pending = heirloomsFor(state.lifetime || 0) - (state.heirlooms || 0);
    statsEl.innerHTML = `Baked this run: ${fmt(state.total)} · Clicks: ${state.clicks.toLocaleString()} · Per click: ${fmt(perClick(), 1)}<br>Golden crumbs caught: ${state.goldens} · Achievements: ${state.achievements.length}/${ACH.length} (+${state.achievements.length}%)<br>Heirloom recipes: ${state.heirlooms || 0} (+${(state.heirlooms || 0) * 2}% production)`;
    const rb = $('rebakeBtn');
    rb.disabled = pending < 1;
    rb.textContent = pending >= 1 ? `Rebake (+${pending.toLocaleString('en-US')} heirloom${pending > 1 ? 's' : ''})` : `Rebake (next heirloom at ${fmt(Math.pow((state.heirlooms || 0) + 1, 3) * 1e9)} all-time)`;
    renderAchievements();
  }

  // ---------- Golden crumb ----------
  let goldenTimer = null, goldenHide = null;
  function scheduleGolden() {
    clearTimeout(goldenTimer);
    goldenTimer = setTimeout(showGolden, 45000 + Math.random() * 75000);
  }
  function showGolden() {
    golden.style.left = (20 + Math.random() * 220) + 'px';
    golden.style.top = (20 + Math.random() * 220) + 'px';
    golden.classList.remove('hidden');
    goldenHide = setTimeout(() => { golden.classList.add('hidden'); scheduleGolden(); }, 12000);
  }
  golden.addEventListener('click', () => {
    clearTimeout(goldenHide);
    golden.classList.add('hidden');
    state.goldens++; Sfx.play('power');
    const roll = Math.random();
    if (roll < 0.45) {
      buff = { mult: 7, until: performance.now() + 30000, label: 'Frenzy! Production ×7' };
      toast('Frenzy! Production ×7 for 30 seconds');
    } else if (roll < 0.62) {
      buff = { mult: 1, clickMult: 50, until: performance.now() + 12000, label: 'Crumb storm! Clicks ×50' };
      toast('Crumb storm! Clicks ×50 for 12 seconds');
    } else if (roll < 0.76 && BUILDINGS.some(b => state.owned[b.id] >= 10)) {
      // Helper rush: one building type you own ×(owned/5+2) for 20s.
      const pool = BUILDINGS.filter(b => state.owned[b.id] >= 10), b = pool[Math.floor(Math.random() * pool.length)];
      const m = Math.round(state.owned[b.id] / 5 + 2);
      buff = { mult: 1, building: b.id, bMult: m, until: performance.now() + 20000, label: `${b.icon} ${b.name} rush! ×${m}` };
      toast(`${b.name} rush! Those helpers bake ×${m} for 20 seconds`);
    } else if (roll < 0.84) {
      // Chain: a burst that sometimes keeps going.
      let gain = 0, links = 0;
      do { links++; gain += Math.max(13, baseCps() * 6 * Math.pow(6, links - 1)); } while (links < 6 && Math.random() < 0.7 && gain < state.crumbs * 0.5);
      state.crumbs += gain; state.total += gain;
      toast(`Crumb chain ×${links}! +${fmt(gain)} crumbs`);
    } else {
      const gain = Math.min(state.crumbs * 0.15, baseCps() * 900) + 13;
      state.crumbs += gain; state.total += gain;
      toast(`Lucky! +${fmt(gain)} crumbs`);
    }
    scheduleGolden();
    render();
  });

  // ---------- Test kitchen minigame ----------
  // Unlocked with your first Brick Oven. Stop the needle inside the golden zone to get a production boost.
  const kitchen = { running: false, start: 0, zone: 0.5, cooldownUntil: 0 };
  const KITCHEN_TIME = 2600, KITCHEN_CD = 90000;
  function kitchenUnlocked() { return state.owned.oven > 0 || (state.bakes || 0) > 0; }
  function kitchenPos(now) { const t = ((now - kitchen.start) % (KITCHEN_TIME * 2)) / KITCHEN_TIME; return t < 1 ? t : 2 - t; }
  $('kitchenBtn').addEventListener('click', () => {
    const now = performance.now();
    if (!kitchen.running) {
      if (now < kitchen.cooldownUntil) return;
      kitchen.running = true; kitchen.start = now; kitchen.zone = 0.2 + Math.random() * 0.6;
      $('kZone').style.left = (kitchen.zone * 100 - 9) + '%';
      $('kitchenBtn').textContent = 'Take it out!'; Sfx.play('click');
      return;
    }
    kitchen.running = false;
    const off = Math.abs(kitchenPos(now) - kitchen.zone);
    state.bakes = (state.bakes || 0) + 1;
    kitchen.cooldownUntil = now + KITCHEN_CD;
    if (off < 0.025) { ovenBuff = { mult: 3, until: now + 60000, label: 'Perfect bake ×3' }; state.perfectBakes = (state.perfectBakes || 0) + 1; toast('Perfect bake! Production ×3 for 60 seconds'); Sfx.play('win'); }
    else if (off < 0.09) { ovenBuff = { mult: 1.5, until: now + 60000, label: 'Good bake ×1.5' }; toast('Nicely baked. Production ×1.5 for 60 seconds'); Sfx.play('power'); }
    else { toast(kitchenPos(now) < kitchen.zone ? 'Still doughy. Try again soon.' : 'Burnt! Try again soon.'); Sfx.play('bad'); }
  });
  function renderKitchen(now) {
    const el = $('kitchen');
    el.classList.toggle('hidden', !kitchenUnlocked());
    if (!kitchenUnlocked()) return;
    $('kNeedle').style.left = (kitchen.running ? kitchenPos(now) * 100 : 0) + '%';
    const btn = $('kitchenBtn');
    if (!kitchen.running) {
      const cd = kitchen.cooldownUntil - now;
      btn.disabled = cd > 0;
      btn.textContent = cd > 0 ? `Oven cooling: ${Math.ceil(cd / 1000)}s` : 'Start a test bake';
    } else btn.disabled = false;
    const ob = ovenBuff && now < ovenBuff.until ? `${ovenBuff.label}: ${Math.ceil((ovenBuff.until - now) / 1000)}s` : '';
    $('kBuff').textContent = ob;
  }

  // ---------- News ticker ----------
  const NEWS = [
    [0, 'Local person discovers that biscuits can be clicked. Experts are baffled.'],
    [0, 'Neighbourhood smells faintly of butter. Nobody is complaining.'],
    [100, 'Spatula sales are up 400%. "I just like flipping things," says one buyer.'],
    [1000, 'Apprentice bakers form a union. Their main demand is more sprinkles.'],
    [1e4, 'Brick ovens now outnumber pets in some districts.'],
    [1e5, 'Economists propose replacing the currency with crumbs. Markets are crumbly.'],
    [1e6, 'Corner bakeries spotted on corners that did not exist last week.'],
    [1e7, 'Flour mills report record grinding. Wheat fields are nervous.'],
    [1e8, 'Biscuit Works opens a museum about itself. Admission: one biscuit.'],
    [1e9, 'Delivery fleets reach every home on the continent. Doorbells exhausted.'],
    [1e10, 'An astronaut reports the smell of shortbread in low orbit.'],
    [1e11, 'Scientists confirm the dough portal leads somewhere "very, very sweet."'],
    [1e12, 'The Flavour Lab synthesises a new taste. It is described as "tuesday."'],
    [1e13, 'The Time Oven delivers tomorrow\'s news: more biscuits.'],
    [1e14, 'Astronomers rename a nearby galaxy "the Crumbly Way."'],
  ];
  let newsIdx = -1, newsNext = 0;
  function renderNews(now) {
    if (now < newsNext) return;
    newsNext = now + 9000;
    const pool = NEWS.filter(n => (state.lifetime || state.total) >= n[0]);
    let i; do { i = Math.floor(Math.random() * pool.length); } while (pool.length > 1 && i === newsIdx);
    newsIdx = i;
    const el = $('news'); el.classList.remove('in'); void el.offsetWidth;
    el.textContent = '📰 ' + pool[i][1]; el.classList.add('in');
  }

  // ---------- Save / load ----------
  function save(showMsg) {
    state.lastSave = Date.now();
    try { localStorage.setItem(SAVE_KEY, JSON.stringify(state)); } catch (e) { /* storage may be disabled */ }
    if (showMsg) toast('Game saved');
  }
  function load() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch (e) { return; }
    if (!raw) return;
    try {
      const data = JSON.parse(raw);
      state = Object.assign(freshState(), data);
      state.owned = Object.assign(freshState().owned, data.owned);
      mods = computeMods();
      const away = Math.min((Date.now() - state.lastSave) / 1000, 8 * 3600);
      const earned = baseCps() * away * 0.5;
      if (earned >= 1) {
        state.crumbs += earned; state.total += earned;
        setTimeout(() => toast(`While you were away your helpers baked ${fmt(earned)} crumbs`), 400);
      }
    } catch (e) { console.warn('Bad save, starting fresh', e); }
  }
  $('saveBtn').addEventListener('click', () => save(true));
  $('resetBtn').addEventListener('click', () => {
    if (!confirm('Reset all Crumb Clicker progress? This cannot be undone.')) return;
    state = freshState(); mods = computeMods(); buff = null; visibleUpgradeIds = '';
    save(); renderUpgrades(); render();
  });
  window.addEventListener('beforeunload', () => save());
  setInterval(() => save(), 15000);

  // ---------- Main loop ----------
  let last = performance.now(), acc = 0;
  function tick(now) {
    const dt = Math.min((now - last) / 1000, 1);
    last = now;
    const gain = cps() * dt;
    state.crumbs += gain; state.total += gain; state.lifetime = (state.lifetime || 0) + gain;
    acc += dt;
    if (acc > 0.1) { acc = 0; checkAchievements(); renderUpgrades(); render(); renderNews(now); }
    renderKitchen(now);
    requestAnimationFrame(tick);
  }
  // Background tabs pause rAF; catch up using wall time when we return.
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      const away = (performance.now() - last) / 1000;
      if (away > 1) { const g = cps() * away; state.crumbs += g; state.total += g; }
      last = performance.now();
    }
  });

  let achShown = -1;
  function renderAchievements() {
    if (achShown === state.achievements.length) return;
    achShown = state.achievements.length;
    $('achList').innerHTML = ACH.map(a => {
      const got = state.achievements.includes(a.id);
      return `<span class="ach ${got ? 'got' : ''}" title="${got ? a.name : 'Locked'}">${got ? '🏆' : '🔒'}</span>`;
    }).join('');
    $('achCount').textContent = `${state.achievements.length}/${ACH.length}`;
  }
  $('rebakeBtn').addEventListener('click', () => {
    const pending = heirloomsFor(state.lifetime || 0) - (state.heirlooms || 0);
    if (pending < 1) return;
    if (!confirm(`Rebake? You'll start over with no crumbs, helpers or upgrades, but gain ${pending} heirloom recipe(s) for a permanent +${pending * 2}% production. Achievements are kept.`)) return;
    const keep = { heirlooms: (state.heirlooms || 0) + pending, lifetime: state.lifetime, rebakes: (state.rebakes || 0) + 1, achievements: state.achievements, goldens: state.goldens, clicks: state.clicks, bakes: state.bakes, perfectBakes: state.perfectBakes, sold: state.sold };
    state = Object.assign(freshState(), keep); mods = computeMods(); buff = null; visibleUpgradeIds = ''; achShown = -1;
    Sfx.play('win'); toast(`Rebaked! Production is now +${keep.heirlooms * 2}% forever.`);
    save(); renderUpgrades(); render();
  });

  window.__clicker = { get state() { return state; }, kitchen, sellValue, priceOf, BUILDINGS, cps };
  load();
  if (!state.lifetime) state.lifetime = state.total;
  renderUpgrades();
  render();
  scheduleGolden();
  requestAnimationFrame(tick);
})();
