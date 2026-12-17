// Longshot rules with no page code: answer matching, scoring, rounds and share text.
// Prompt data lives in data-*.js: {id, pack, q, source, note, tiers: [5 lists of "Shown|alias|alias"], strip?: [words]}.
(function (root) {
  'use strict';
  const TIERS = [
    { key: 'common', label: 'Common', sky: 'Naked eye', pts: 10, emoji: '⚪' },
    { key: 'uncommon', label: 'Uncommon', sky: 'Binoculars', pts: 25, emoji: '🔵' },
    { key: 'rare', label: 'Rare', sky: 'Telescope', pts: 50, emoji: '🟣' },
    { key: 'veryrare', label: 'Very rare', sky: 'Observatory', pts: 80, emoji: '🟠' },
    { key: 'legendary', label: 'Legendary', sky: 'Deep field', pts: 100, emoji: '🌟' },
  ];
  const MISS_EMOJI = '⬛';
  const PROMPTS_PER_ROUND = 7, SECONDS = 30, STREAK_AT = 3, STREAK_MULT = 1.2;
  const PACKS = [
    { id: 'places', name: 'Places' }, { id: 'science', name: 'Science & nature' }, { id: 'history', name: 'History & society' },
    { id: 'sport', name: 'Sport & games' }, { id: 'arts', name: 'Arts & entertainment' }, { id: 'words', name: 'Words & symbols' },
  ];
  const START = Date.UTC(2026, 11, 1);
  // prompts about people and teams also accept the last word or two of a name ("Lincoln", "Red Sox")
  const SHORT_FORMS = new Set(['us-presidents', 'uk-pms', 'henry-wives', 'apostles', 'un-sg', 'moonwalkers', 'f1-champions', 'chess-champions', 'nfl', 'nba', 'mlb', 'nhl', 'epl-champions', 'fellowship']);   // daily #1 is 1 December 2026

  // ---------- matching ----------
  /** Lower case, no accents or punctuation, "&" as "and", no leading article, no filler words, no spaces. */
  function normalize(s, strip = []) {
    let t = String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
      .replace(/&/g, ' and ').replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
    t = t.replace(/^(the|a|an) /, '');
    if (strip.length) t = t.split(' ').filter(w => !strip.includes(w)).join(' ');
    return t.replace(/ /g, '');
  }
  const words = (s, strip = []) => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’`]/g, '').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(w => w && !strip.includes(w));

  /** Build lookup tables for one prompt (cached on the prompt object). */
  function index(prompt) {
    if (prompt._idx) return prompt._idx;
    const strip = prompt.strip || [];
    const answers = [];
    const strong = new Map(), weak = new Map();
    const add = (map, key, i) => { if (!key) return; if (!map.has(key)) map.set(key, new Set()); map.get(key).add(i); };
    prompt.tiers.forEach((list, tier) => list.forEach(entry => {
      const [display, ...aliases] = entry.split('|');
      const i = answers.length;
      answers.push({ display, tier, aliases });
      for (const a of [display, ...aliases]) {
        add(strong, normalize(a, strip), i);
        // the same name without middle initials ("John F. Kennedy" -> "John Kennedy")
        const ws = words(a, strip);
        if (ws.some(w => w.length === 1 && /[a-z]/.test(w)) && ws.length > 2) add(strong, normalize(ws.filter(w => w.length > 1 || /\d/.test(w)).join(' ')), i);
      }
      // weak keys: the last word or two of the shown name ("Cowboys", "Red Sox", "Lincoln")
      const ws = words(display, strip).filter(w => !['the', 'a', 'an', 'of'].includes(w));
      if (SHORT_FORMS.has(prompt.id) && ws.length >= 2) {
        if (ws[ws.length - 1].length >= 3) add(weak, ws[ws.length - 1], i);
        if (ws.length >= 3) add(weak, ws.slice(-2).join(''), i);
      }
    }));
    prompt._idx = { answers, strong, weak, strip };
    return prompt._idx;
  }

  /** Optimal string alignment distance (Levenshtein plus adjacent swaps), stopping early past `max`. */
  function distance(a, b, max = 2) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) {
      let rowMin = Infinity;
      for (let j = 1; j <= b.length; j++) {
        const cost = a[i - 1] === b[j - 1] ? 0 : 1;
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
        rowMin = Math.min(rowMin, d[i][j]);
      }
      if (rowMin > max) return max + 1;
    }
    return d[a.length][b.length];
  }
  const typoAllowance = n => n >= 9 ? 2 : n >= 5 ? 1 : 0;

  /** Check an answer. Returns {status:'ok', answer, tier, typo} | {status:'ambiguous', options} | {status:'invalid'} | {status:'empty'}.
   *  Unlisted answers are never accepted. A typo counts only when it is close to exactly one listed answer. */
  function match(prompt, input) {
    const idx = index(prompt);
    const key = normalize(input, idx.strip);
    if (!key) return { status: 'empty' };
    const pick = set => {
      const list = [...set];
      if (list.length === 1) { const a = idx.answers[list[0]]; return { status: 'ok', answer: a.display, tier: a.tier, typo: false }; }
      return { status: 'ambiguous', options: list.map(i => idx.answers[i].display) };
    };
    if (idx.strong.has(key)) return pick(idx.strong.get(key));
    if (idx.weak.has(key)) return pick(idx.weak.get(key));
    const allow = typoAllowance(key.length);
    if (allow) {
      const near = new Set();
      for (const [k, set] of idx.strong) if (k.length >= 5 && distance(key, k, allow) <= allow) set.forEach(i => near.add(i));
      if (near.size === 1) { const a = idx.answers[[...near][0]]; return { status: 'ok', answer: a.display, tier: a.tier, typo: true }; }
    }
    return { status: 'invalid' };
  }

  // ---------- scoring ----------
  /** Points for one prompt. streakBefore = valid answers in a row before this one. */
  function score({ tier, valid, wager, streakBefore }) {
    if (!valid) return { points: 0, mult: 1, streak: 0, wagerWon: false };
    const streak = streakBefore + 1;
    const mult = streak >= STREAK_AT ? STREAK_MULT : 1;
    let points = TIERS[tier].pts * mult;
    let wagerWon = false;
    if (wager) { wagerWon = tier >= 1; points = wagerWon ? points * 2 : 0; }
    return { points: Math.round(points), mult, streak, wagerWon };
  }

  // ---------- rounds ----------
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuffled(list, r) { const a = list.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const dayNumber = (date = new Date()) => Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - START) / 86400000) + 1;

  /** The daily round: 7 prompts, at most 2 from any pack, the same for everyone on that day. */
  function dailyRound(prompts, n) {
    const r = rng(7919 * n + 17), out = [], perPack = {};
    for (const p of shuffled(prompts, r)) {
      if ((perPack[p.pack] || 0) >= 2) continue;
      perPack[p.pack] = (perPack[p.pack] || 0) + 1; out.push(p.id);
      if (out.length === PROMPTS_PER_ROUND) break;
    }
    return out;
  }
  /** Draw prompts nobody has seen yet; when the pool runs out, start again with a fresh pool. Returns {ids, seen}. */
  function drawUnseen(pool, seen, count = PROMPTS_PER_ROUND, r = Math.random) {
    const ids = pool.map(p => p.id);
    let fresh = shuffled(ids.filter(id => !seen.includes(id)), r);
    let nextSeen = seen.slice();
    if (fresh.length < count) {
      const take = fresh;
      nextSeen = nextSeen.filter(id => !ids.includes(id));           // pool exhausted: reset it
      const refill = shuffled(ids.filter(id => !take.includes(id)), r);
      fresh = take.concat(refill);
    }
    const pick = fresh.slice(0, Math.min(count, ids.length));
    return { ids: pick, seen: nextSeen.concat(pick) };
  }

  /** The rarest listed answers the player did not give (spoilers are fine on the end screen). */
  function bestMissed(prompt, given, n = 3) {
    const idx = index(prompt), out = [];
    for (let t = TIERS.length - 1; t >= 0 && out.length < n; t--) {
      for (const a of idx.answers) if (a.tier === t && a.display !== given && out.length < n) out.push({ answer: a.display, tier: t });
    }
    return out;
  }
  const answerCount = prompt => index(prompt).answers.length;

  /** Share text with no prompts or answers in it. */
  function shareText(title, results, total) {
    const row = results.map(r => (r.valid ? TIERS[r.tier].emoji : MISS_EMOJI) + (r.wager ? '²' : '')).join('');
    return `${title} 🔭 ${total} pts\n${row}`;
  }

  // ---------- computer rivals (one-player mode) ----------
  const RIVAL_SKILL = {          // chance of a miss, then weights for common..legendary
    easy: { miss: 0.25, w: [40, 30, 18, 9, 3] },
    normal: { miss: 0.14, w: [24, 30, 25, 15, 6] },
    hard: { miss: 0.07, w: [10, 20, 30, 26, 14] },
  };
  const RIVAL_NAMES = ['Vega', 'Orion', 'Lyra', 'Draco', 'Cygnus'];
  /** A rival's answer to a prompt: {answer, tier} or null for a miss. Picks only listed answers. */
  function rivalAnswer(prompt, skill, r = Math.random) {
    const k = RIVAL_SKILL[skill] || RIVAL_SKILL.normal;
    if (r() < k.miss) return null;
    const answers = index(prompt).answers;
    const byTier = TIERS.map((_, t) => answers.filter(a => a.tier === t));
    const total = k.w.reduce((a, w, t) => a + (byTier[t].length ? w : 0), 0);
    let x = r() * total, tier = 0;
    for (let t = 0; t < TIERS.length; t++) { if (!byTier[t].length) continue; x -= k.w[t]; tier = t; if (x <= 0) break; }
    const list = byTier[tier];
    return { answer: list[Math.floor(r() * list.length)].display, tier };
  }

  const api = { RIVAL_SKILL, RIVAL_NAMES, rivalAnswer, TIERS, MISS_EMOJI, PACKS, PROMPTS_PER_ROUND, SECONDS, STREAK_AT, STREAK_MULT, START, normalize, index, distance, match, score, rng, shuffled, dayNumber, dailyRound, drawUnseen, bestMissed, answerCount, shareText };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LongshotLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
