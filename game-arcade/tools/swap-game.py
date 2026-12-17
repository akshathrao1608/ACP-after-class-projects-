#!/usr/bin/env python3
"""Replace one game on the shelf with another.
usage: swap-game.py OLD_ID NEW_ID 'New Name' 'Genre' '#colour' '#ink' 'home text' 'README row (markdown, no leading |)' 'README note or -'
Turns games/OLD_ID into a redirect page, swaps the home-page entry and the README row, and
replaces the README note line that starts with '- **Old Name**' (old name read from the home entry)."""
import re, sys, os, shutil
old, new, name, genre, colour, ink, text, row, note = sys.argv[1:10]
home = open('index.html').read()
m = re.search(r"\{ id: '%s', name: '([^']+)'[^\n]*?\},?" % re.escape(old), home)
assert m, 'home entry not found'
old_name = m.group(1)
h = re.search(r"h: (\d+)", m.group(0)).group(1)
js_text = text.replace("'", "\\'")
entry = "{ id: '%s', name: '%s', genre: '%s', colour: '%s', ink: '%s', h: %s, text: '%s' }," % (new, name, genre, colour, ink, h, js_text)
home = home.replace(m.group(0), entry)
open('index.html', 'w').write(home)
rd = open('README.md').read()
lines = rd.split('\n')
for i, l in enumerate(lines):
    if l.startswith('| **%s** |' % old_name): lines[i] = '| ' + row
    elif l.startswith('- **%s**' % old_name):
        lines[i] = note if note != '-' else ''
rd = '\n'.join(l for l in lines)
rd = rd.rstrip('\n') + '\n'
if '- **%s** replaces %s' % (name, old_name) not in rd:
    rd = rd.replace('- **Starforge** replaces Crumb Clicker', '- **%s** replaces %s (whose old link now redirects).\n- **Starforge** replaces Crumb Clicker' % (name, old_name), 1)
open('README.md', 'w').write(rd)
d = 'games/%s' % old
for f in os.listdir(d):
    p = os.path.join(d, f)
    if os.path.isdir(p): shutil.rmtree(p)
    else: os.remove(p)
open(os.path.join(d, 'index.html'), 'w').write('''<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>%s has moved · Arcade Shelf</title>
<meta http-equiv="refresh" content="0; url=../%s/index.html">
<link rel="canonical" href="../%s/index.html">
</head>
<body>
<p>%s has been replaced by <a href="../%s/index.html">%s</a>.</p>
</body>
</html>
''' % (old_name, new, new, old_name, new, name))
t = 'assets/thumbs/%s.svg' % old
if os.path.exists(t) and os.path.exists('assets/thumbs/%s.svg' % new): os.remove(t)
print('swapped', old_name, '->', name)
