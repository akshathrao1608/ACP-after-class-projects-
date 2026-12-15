// Rare Finds — trivia where rarer correct answers score more
(() => {
  'use strict';
  const BANK = window.RARE_FINDS_QUESTIONS;
  const PER_ROUND = 7, SECONDS = 30;
  const TIER_POINTS = [10, 40, 70, 100];
  const TIER_NAMES = ['Common', 'Uncommon', 'Rare', 'Very rare'];
  const TIER_GEMS = ['⚪', '🔵', '🟣', '🟡'];
  const LAYERS = ['Topsoil', 'Clay', 'Bedrock', 'Crystal vein'];
  const DEPTH = [120, 480, 1250, 3000]; // metres dug for each tier
  const CATS = window.RARE_FINDS_CATEGORIES || [{ id: 'mixed', name: 'Mixed bag' }];
  let category = 'mixed';
  const STORE = 'arcadeshelf.rarefinds.v1';

  const $ = id => document.getElementById(id);
  let store = {};
  try { store = JSON.parse(localStorage.getItem(STORE)) || {}; } catch (e) { store = {}; }

  // ---------- Answer matching ----------
  function normalize(s) {
    let t = s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    t = t.replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[-_./,]/g, ' ');
    t = t.replace(/[^a-z0-9+# ]/g, '').replace(/\s+/g, ' ').trim();
    t = t.replace(/^(the|a|an) /, '');
    return t;
  }
  const deplural = s => (s.length > 3 ? s.replace(/(es|s)$/, '') : s);

  function lev(a, b, cap = 2) {
    if (Math.abs(a.length - b.length) > cap) return 99;
    const dp = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) dp[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) dp[i][j] = Math.min(dp[i][j], dp[i - 2][j - 2] + 1); // swapped letters count as one slip
    }
    return dp[a.length][b.length];
  }

  // Build a lookup of { form, display, tier } for a question.
  function forms(question) {
    const out = [];
    question.tiers.forEach((list, tier) => list.forEach(entry => {
      const parts = entry.split('|');
      parts.forEach(p => out.push({ form: normalize(p), display: parts[0], tier }));
    }));
    return out;
  }

  function judge(question, raw) {
    const guess = normalize(raw);
    if (!guess) return null;
    const all = forms(question);
    let hit = all.find(f => f.form === guess) || all.find(f => deplural(f.form) === deplural(guess));
    if (hit) return hit;
    // Not on the list as typed: snap to the closest accepted spelling, if it is close enough to be the same word.
    // Lenient allowance that grows with length: 1 slip for 3–4 letters, 2 for 5–6, 3 for 7–9, 4 beyond.
    const allowFor = n => (n <= 2 ? 0 : n <= 4 ? 1 : n <= 6 ? 2 : n <= 9 ? 3 : 4);
    let best = null, bestD = 99;
    for (const f of all) {
      const allowed = allowFor(Math.min(f.form.length, guess.length));
      if (!allowed) continue;
      const one = w => (w.length > 4 ? w.replace(/s$/, '') : w);
      const d = Math.min(lev(guess, f.form, allowed), lev(one(guess), one(f.form), allowed));
      // Ties go to the more common answer, which is the likelier intended word.
      if (d >= 2 && f.form[0] !== guess[0]) continue; // bigger slips must at least start with the right letter
      if (d <= allowed && (d < bestD || (d === bestD && f.tier < best.tier))) { bestD = d; best = f; }
    }
    if (best) return Object.assign({}, best, { corrected: true });
    // The start of a long answer ("tyranno" for tyrannosaurus) counts too; the most common match wins.
    if (guess.length >= 4) {
      const pre = all.filter(f => f.form.length > guess.length && f.form.length <= guess.length * 2 && f.form.startsWith(guess)).sort((a, b) => a.tier - b.tier)[0];
      if (pre) return Object.assign({}, pre, { corrected: true });
    }
    // A single distinctive word of a longer answer ("mamba" for "black mamba") counts, if only one answer contains it.
    if (guess.length >= 5 && !guess.includes(' ')) {
      const byWord = all.filter(f => f.form.split(' ').includes(guess));
      const names = [...new Set(byWord.map(f => f.display))];
      if (names.length === 1) return Object.assign({}, byWord[0], { corrected: true });
    }
    return null;
  }

  // ---------- Round flow ----------
  let round = null, timer = null, deadline = 0;

  function seeded(seed) {
    let s = seed >>> 0;
    return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function todayKey() { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
  function pick(rand, cat) {
    const pool = cat && cat !== 'mixed' ? BANK.filter(q => q.cat === cat) : BANK;
    const idx = pool.map((_, i) => i);
    for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [idx[i], idx[j]] = [idx[j], idx[i]]; }
    return idx.slice(0, PER_ROUND).map(i => pool[i]);
  }

  function start(daily) {
    let rand = Math.random;
    if (daily) {
      const key = todayKey();
      let h = 0; for (const ch of key) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
      rand = seeded(h);
    }
    round = { daily, cat: daily ? 'mixed' : category, qs: pick(rand, daily ? 'mixed' : category), i: 0, score: 0, answers: [], depth: 0 };
    show('play');
    ask();
  }

  function show(id) { ['intro', 'play', 'summary'].forEach(s => $(s).classList.toggle('hidden', s !== id)); }

  function ask() {
    $('dig').classList.add('hidden');
    const q = round.qs[round.i];
    $('qNum').textContent = `Question ${round.i + 1} / ${PER_ROUND}`;
    $('score').textContent = `Score ${round.score}`;
    $('prompt').textContent = q.q;
    $('answer').value = ''; $('answer').disabled = false;
    $('answerForm').querySelector('button').disabled = false;
    $('result').classList.add('hidden'); $('reveal').classList.add('hidden'); $('nextBtn').classList.add('hidden');
    round.misses = []; $('tries').innerHTML = ''; $('passBtn').classList.remove('hidden');
    $('answer').focus();
    deadline = performance.now() + SECONDS * 1000;
    clearInterval(timer);
    timer = setInterval(() => {
      const left = Math.max(0, deadline - performance.now());
      $('timerBar').style.width = (left / (SECONDS * 1000) * 100) + '%';
      if (left <= 0) submit(true);
    }, 100);
  }

  function submit(timeout) {
    const q = round.qs[round.i];
    const raw = timeout ? '' : $('answer').value;
    const hit = raw ? judge(q, raw) : null;
    // Unlimited tries: a wrong answer just goes on the "tried" list and the clock keeps running.
    if (!timeout && !hit) {
      const n = normalize(raw);
      const again = round.misses.includes(n);
      if (!again) round.misses.push(n);
      $('tries').innerHTML = round.misses.map(m => `<span class="miss">${escapeHtml(m)}</span>`).join('') + `<span class="tries-note">${again ? 'Already tried that one.' : 'Not on our list. Keep going!'}</span>`;
      const box = $('answerForm'); box.classList.remove('shake'); void box.offsetWidth; box.classList.add('shake');
      $('answer').value = ''; $('answer').focus({ preventScroll: true });
      Sfx.play('bad');
      return;
    }
    clearInterval(timer);
    $('passBtn').classList.add('hidden');
    const pts = hit ? TIER_POINTS[hit.tier] : 0;
    round.score += pts;
    round.answers.push({ q: q.q, raw, hit, pts });
    $('answer').disabled = true;
    $('answerForm').querySelector('button').disabled = true;
    round.depth += hit ? DEPTH[hit.tier] : 0;
    dig(hit);
    const res = $('result');
    res.classList.remove('hidden', 'bad');
    if (hit) {
      res.innerHTML = `${hit.corrected ? `<span class="fix">"${escapeHtml(raw)}" → read as ${escapeHtml(cap(hit.display))}</span>` : ''}<span class="t${hit.tier}">${TIER_GEMS[hit.tier]} ${cap(hit.display)}: ${TIER_NAMES[hit.tier]}!</span><span class="pts">+${pts} points</span>`;
    } else {
      res.classList.add('bad');
      res.innerHTML = (submit.passed ? 'Passed.' : "Time's up!") + `<span class="pts">0 points${round.misses.length ? ` · ${round.misses.length} wrong ${round.misses.length > 1 ? 'tries' : 'try'}` : ''}</span>`;
    }
    // Show a sample of accepted answers from each tier.
    $('reveal').innerHTML = q.tiers.map((list, t) => {
      const names = list.map(e => e.split('|')[0]);
      const sample = names.slice(0, 6).map(n => (hit && hit.display === n ? `<span class="mine">${cap(n)}</span>` : cap(n)));
      if (hit && hit.tier === t && names.indexOf(hit.display) >= 6) sample.push(`<span class="mine">${cap(hit.display)}</span>`);
      const more = names.length - sample.length;
      return `<div><b class="t${t}">${TIER_NAMES[t]} (${TIER_POINTS[t]})</b> ${sample.join(', ')}${more > 0 ? ` … +${more} more` : ''}</div>`;
    }).join('');
    res.classList.add('hidden');
    const next = $('nextBtn');
    next.textContent = round.i + 1 < PER_ROUND ? 'Next question →' : 'See results';
    clearTimeout(submit.t);
    submit.t = setTimeout(() => {
      res.classList.remove('hidden'); $('reveal').classList.remove('hidden');
      $('score').textContent = `Score ${round.score}`;
      next.classList.remove('hidden'); next.focus();
    }, reduceMotion ? 0 : 1250);
  }

  // Dig animation: the drill bores down through the layers to the depth of your answer's tier.
  const reduceMotion = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function dig(hit) {
    const el = $('dig'), drill = $('drill'), gem = $('gem'), depthEl = $('depthNum');
    el.classList.remove('hidden', 'struck', 'dry', 'quake');
    el.querySelectorAll('.layer').forEach(l => l.classList.remove('lit', 'passed'));
    gem.className = 'gem';
    const rays = $('rays'), stamp = $('stamp'), pips = [...document.querySelectorAll('#rarity .pip')];
    rays.className = 'rays'; stamp.className = 'stamp'; stamp.textContent = '';
    pips.forEach(p => { p.className = 'pip'; });
    el.querySelectorAll('.confetti').forEach(c => c.remove());
    const tier = hit ? hit.tier : 3;
    const target = hit ? (tier + 0.5) / 4 : 1;
    drill.style.transition = 'none'; drill.style.height = '0%';
    void drill.offsetWidth;
    const dur = reduceMotion ? 0 : 950;
    drill.style.transition = `height ${dur}ms cubic-bezier(.5,.05,.6,1)`;
    drill.style.height = (target * 100) + '%';
    const goal = hit ? DEPTH[tier] : 0, t0 = performance.now();
    Sfx.play('click');
    // Light the rarity meter one notch per layer as the drill passes it.
    const reach = hit ? tier : -1;
    for (let k = 0; k <= reach; k++) setTimeout(() => {
      pips[k].classList.add('on', 't' + k);
      el.querySelectorAll('.layer')[k].classList.add('passed');
      Sfx.play('tick');
    }, reduceMotion ? 0 : dur * (k + 0.5) / 4);
    (function count() {
      const k = Math.min(1, (performance.now() - t0) / Math.max(1, dur));
      depthEl.textContent = Math.round((hit ? goal : 3200) * k * k).toLocaleString('en-US') + ' m';
      if (k < 1) requestAnimationFrame(count);
    })();
    setTimeout(() => {
      if (hit) {
        el.classList.add('struck');
        el.querySelectorAll('.layer')[tier].classList.add('lit');
        gem.style.top = (target * 100) + '%';
        gem.className = `gem t${tier} pop`;
        gem.textContent = '';
        rays.style.top = (target * 100) + '%';
        rays.className = `rays t${tier} on`;
        stamp.textContent = TIER_NAMES[tier] + '!';
        stamp.className = `stamp t${tier} on`;
        if (tier >= 2 && !reduceMotion) {
          const strata = el.querySelector('.strata'), colors = tier === 3 ? ['#ffd166', '#fff1b8', '#f0a020', '#ffffff'] : ['#c792ff', '#e7cbff', '#8f4fe0', '#ffffff'];
          for (let k = 0; k < (tier === 3 ? 44 : 24); k++) {
            const c = document.createElement('i'); c.className = 'confetti';
            const a = Math.random() * Math.PI * 2, v = 50 + Math.random() * 110;
            c.style.cssText = `top:${target * 100}%;background:${colors[k % colors.length]};--dx:${Math.cos(a) * v}px;--dy:${Math.sin(a) * v - 40}px;--r:${Math.random() * 720 - 360}deg;animation-delay:${Math.random() * 120}ms`;
            strata.appendChild(c);
          }
        }
        if (tier === 3 && !reduceMotion) el.classList.add('quake');
        Sfx.play(tier >= 2 ? 'win' : 'good');
      } else {
        el.classList.add('dry'); depthEl.textContent = 'Dry hole';
        Sfx.play('bad');
      }
    }, dur);
  }

  function finish() {
    show('summary');
    const max = PER_ROUND * 100;
    $('finalScore').textContent = `You scored ${round.score} / ${max}`;
    $('finalDepth').textContent = `You dug ${round.depth.toLocaleString('en-US')} m · ${CATS.find(c => c.id === round.cat).name}`;
    store.deepest = Math.max(store.deepest || 0, round.depth);
    $('recap').innerHTML = round.answers.map(a => `<li>${a.q}: <b>${a.hit ? cap(a.hit.display) : (a.raw ? escapeHtml(a.raw) : '-')}</b> <span>${a.hit ? TIER_GEMS[a.hit.tier] + ' +' + a.pts : '✖ 0'}</span></li>`).join('');
    const key = round.daily ? 'daily-' + todayKey() : 'random';
    store.best = Math.max(store.best || 0, round.score);
    if (round.daily && store[key] === undefined) {
      // Daily streak: consecutive calendar days with a finished daily.
      const y = new Date(); y.setDate(y.getDate() - 1);
      const yKey = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
      store.streak = store.lastDaily === yKey ? (store.streak || 0) + 1 : 1;
      store.bestStreak = Math.max(store.bestStreak || 0, store.streak);
      store.lastDaily = todayKey();
      // Count gems found by tier for a collection total.
      store.gems = store.gems || [0, 0, 0, 0];
      round.answers.forEach(a => { if (a.hit) store.gems[a.hit.tier]++; });
    }
    if (round.daily) store[key] = round.score;
    try { localStorage.setItem(STORE, JSON.stringify(store)); } catch (e) { /* ignore */ }
    updateBest();
  }

  function shareText() {
    const gems = round.answers.map(a => (a.hit ? TIER_GEMS[a.hit.tier] : '✖')).join('');
    return `Rare Finds ${round.daily ? todayKey() : `(${CATS.find(c => c.id === round.cat).name})`}: ${round.score}/${PER_ROUND * 100}${round.daily && store.streak > 1 ? ` · ${store.streak}-day streak` : ''}\n${gems}`;
  }

  function updateBest() {
    const today = store['daily-' + todayKey()];
    const y = new Date(); y.setDate(y.getDate() - 1);
    const yKey = `${y.getFullYear()}-${y.getMonth() + 1}-${y.getDate()}`;
    const live = store.lastDaily === todayKey() || store.lastDaily === yKey ? store.streak || 0 : 0;
    const gems = store.gems ? ` Gems found in dailies: ${store.gems.map((n, i) => TIER_GEMS[i] + n).join(' ')}.` : '';
    $('bestLine').textContent = (store.best ? `Best score: ${store.best}.` : '') + (today !== undefined ? ` Today's daily: ${today}.` : '') +
      (live ? ` Daily streak: ${live} day${live > 1 ? 's' : ''} (best ${store.bestStreak}).` : '') + gems;
  }

  const cap = s => s.replace(/\b[a-z]/g, c => c.toUpperCase());
  const escapeHtml = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); setTimeout(() => t.classList.remove('show'), 2000); }

  $('answerForm').addEventListener('submit', e => { e.preventDefault(); if (!$('answer').value.trim()) return; submit(false); });
  $('passBtn').addEventListener('click', () => { if (!round || $('answer').disabled) return; submit.passed = true; submit(true); submit.passed = false; });
  $('nextBtn').addEventListener('click', () => { round.i++; if (round.i < PER_ROUND) ask(); else finish(); });
  $('dailyBtn').addEventListener('click', () => start(true));
  $('randomBtn').addEventListener('click', () => start(false));
  $('cats').innerHTML = CATS.map(c => `<button class="cat" data-c="${c.id}">${c.name}<small>${c.id === 'mixed' ? BANK.length : BANK.filter(q => q.cat === c.id).length} prompts</small></button>`).join('');
  const syncCats = () => { document.querySelectorAll('.cat').forEach(b => b.classList.toggle('on', b.dataset.c === category)); $('randomBtn').textContent = category === 'mixed' ? 'Random round' : `Play ${CATS.find(c => c.id === category).name}`; };
  $('cats').addEventListener('click', e => { const b = e.target.closest('.cat'); if (b) { category = b.dataset.c; syncCats(); } });
  syncCats();
  $('againBtn').addEventListener('click', () => start(false));
  $('menuBtn').addEventListener('click', () => show('intro'));
  $('copyBtn').addEventListener('click', () => {
    const txt = shareText();
    if (navigator.clipboard) navigator.clipboard.writeText(txt).then(() => toast('Result copied'), () => toast(txt));
    else toast(txt);
  });

  // Exposed for automated checks only.
  window.__rareFinds = { judge, normalize, get round() { return round; } };
  updateBest();
})();
