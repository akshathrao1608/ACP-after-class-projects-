// Letterlock rules with no page code, so they can be unit-tested in Node (tests/letterlock.test.js).
(function (root) {
  'use strict';
  const LENGTHS = { 4: 6, 5: 6, 6: 7 };           // word length -> guesses allowed

  /** Mark every letter of a guess: 'locked' (right spot), 'loose' (in the word elsewhere) or 'absent'.
   *  Repeated letters count properly: a letter is only marked loose as many times as the answer
   *  still has unmatched copies of it, after the locked ones are taken. */
  function feedback(guess, answer) {
    guess = guess.toLowerCase(); answer = answer.toLowerCase();
    if (guess.length !== answer.length) throw new Error('length mismatch');
    const n = guess.length, res = Array(n).fill('absent'), left = {};
    for (let i = 0; i < n; i++) {
      if (guess[i] === answer[i]) res[i] = 'locked';
      else left[answer[i]] = (left[answer[i]] || 0) + 1;
    }
    for (let i = 0; i < n; i++) {
      if (res[i] === 'locked') continue;
      const c = guess[i];
      if (left[c] > 0) { res[i] = 'loose'; left[c]--; }
    }
    return res;
  }

  /** Hard mode: a guess must keep every locked letter in place and contain each revealed letter
   *  at least as many times as it has been shown locked or loose in one earlier guess.
   *  Returns null when the guess is allowed, or a message saying what it is missing. */
  function hardModeError(guess, history) {
    guess = guess.toLowerCase();
    for (const { word, marks } of history) {
      for (let i = 0; i < word.length; i++) {
        if (marks[i] === 'locked' && guess[i] !== word[i]) return `Letter ${i + 1} must be ${word[i].toUpperCase()}`;
      }
      const need = {};
      for (let i = 0; i < word.length; i++) if (marks[i] !== 'absent') need[word[i]] = (need[word[i]] || 0) + 1;
      for (const c in need) {
        const have = [...guess].filter(x => x === c).length;
        if (have < need[c]) return need[c] > 1 ? `Guess must contain ${need[c]} × ${c.toUpperCase()}` : `Guess must contain ${c.toUpperCase()}`;
      }
    }
    return null;
  }

  /** Best known state of each letter for the keyboard: locked beats loose beats absent. */
  function keyStates(history) {
    const rank = { absent: 1, loose: 2, locked: 3 }, out = {};
    for (const { word, marks } of history) {
      for (let i = 0; i < word.length; i++) {
        const c = word[i], m = marks[i];
        if (!out[c] || rank[m] > rank[out[c]]) out[c] = m;
      }
    }
    return out;
  }

  /** Small seeded generator (mulberry32) so daily words and duel links are the same for everyone. */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffled(arr, seed) {
    const a = arr.slice(), r = rng(seed);
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  /** The daily answer for a length: a fixed shuffle walked one word per day, so no repeats for a full cycle. */
  function dailyWord(answers, len, day) {
    const order = shuffled(answers, 9000 + len * 101);
    return order[((day % order.length) + order.length) % order.length];
  }
  function dayNumber(date = new Date()) {
    return Math.floor((Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) - Date.UTC(2026, 0, 1)) / 86400000);
  }

  /** Vault run: words are 4,5,5,6,6 letters. Base guesses per word plus whatever was left from the last one. */
  const VAULT_LENGTHS = [4, 5, 5, 6, 6];
  function vaultGuesses(len, carried) { return LENGTHS[len] + Math.max(0, carried); }

  /** Perk "remove 5 wrong letters": picks up to 5 letters that are not in the answer and not yet marked. */
  function lettersToRemove(answer, known, seed, n = 5) {
    const pool = [...'abcdefghijklmnopqrstuvwxyz'].filter(c => !answer.includes(c) && !known[c]);
    return shuffled(pool, seed).slice(0, n);
  }
  /** Perk "reveal a vowel": the first position holding a vowel the player has not locked yet (or null). */
  function vowelToReveal(answer, lockedPositions) {
    for (let i = 0; i < answer.length; i++) if ('aeiou'.includes(answer[i]) && !lockedPositions.has(i)) return i;
    return null;
  }

  /** Duel links: one seed picks a 4-, a 5- and a 6-letter word. */
  function duelWords(answers, seed) {
    return [4, 5, 6].map(len => shuffled(answers[len], seed * 7 + len)[0]);
  }

  const api = { LENGTHS, feedback, hardModeError, keyStates, rng, shuffled, dailyWord, dayNumber, VAULT_LENGTHS, vaultGuesses, lettersToRemove, vowelToReveal, duelWords };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.LetterlockLogic = api;
})(typeof window !== 'undefined' ? window : globalThis);
