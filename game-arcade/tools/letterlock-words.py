#!/usr/bin/env python3
"""Builds games/letterlock/words.js.

Answers (hand-filtered, common, inoffensive):
  4 letters: tools/letterlock-answers4.txt   6 letters: tools/letterlock-answers6.txt
  5 letters: the hand-filtered Six Tries answer list.
Accepted guesses (openly licensed / public domain):
  5 letters: the Six Tries guess list (ENABLE, public domain, plus Webster's Second, public domain).
  4 and 6 letters: Webster's Second International (public domain, /usr/share/dict/web2 on macOS),
  plus regular inflections of words already accepted (plurals, -ed, -er, -ing), because Webster's
  lists base forms only.
"""
import json, re, subprocess
DROP = set('fox prize maps toes does them they that what when than then upon such much cliffs lemons victim'.split())
web = set(w.strip() for w in open('/usr/share/dict/web2') if re.fullmatch(r'[a-z]+', w.strip()))
def load_js(path, name):
    out = subprocess.run(['node', '-e', f"global.window={{}};require('./{path}');console.log(JSON.stringify(window.{name}))"], capture_output=True, text=True, check=True)
    return json.loads(out.stdout)
a5 = sorted(set(load_js('tools/data/five-answers.js', 'SIX_TRIES_WORDS')))
g5 = set(load_js('tools/data/five-guesses.js', 'SIX_TRIES_GUESSES'))
ans = {5: a5}
for n in (4, 6):
    ans[n] = sorted({w for w in open(f'tools/letterlock-answers{n}.txt').read().split() if len(w) == n and w not in DROP})
w = {n: {x for x in web if len(x) == n} for n in range(3, 7)}
g = {4: set(w[4]) | set(ans[4]), 5: g5 | set(ans[5]), 6: set(w[6]) | set(ans[6])}
for x in w[3]: g[4].add(x + 's')
for x in g[5]:
    g[6].add(x + 's')
    if x.endswith('e'): g[6].update([x + 'd', x + 'r'])
for x in ans[4] + sorted(w[4] & set(ans[4])):
    if not x.endswith('e'): g[6].update([x + 'ed', x + 'er'])
    if x.endswith(('s', 'x', 'z', 'ch', 'sh')): g[6].add(x + 'es')
for x in w[3]: g[6].add(x + 'ing')
for n in (4, 5, 6):
    g[n] = sorted(x for x in g[n] if len(x) == n)
    assert set(ans[n]) <= set(g[n])
with open('games/letterlock/words.js', 'w') as f:
    f.write('// Letterlock word lists. Built by tools/letterlock-words.py; see that file for sources and licences.\n')
    f.write('window.LETTERLOCK_ANSWERS = ' + json.dumps({n: ' '.join(ans[n]) for n in ans}) + ';\n')
    f.write('window.LETTERLOCK_GUESSES = ' + json.dumps({n: ' '.join(g[n]) for n in g}) + ';\n')
print({n: (len(ans[n]), len(g[n])) for n in ans})
