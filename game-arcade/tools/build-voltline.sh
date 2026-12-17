#!/bin/sh
# Bundle Voltline's client (voltline.js + vendored three.js) into one classic script, so the game
# also runs from file:// where browsers refuse ES module imports. Rerun after editing voltline.js.
set -e
cd "$(dirname "$0")/.."
tidemark/node_modules/.bin/rolldown games/voltline/voltline.js --format iife --minify \
  --banner '/* Voltline client bundle. Source: games/voltline/voltline.js. Includes three.js 0.187.0 (MIT, see vendor/THREE-LICENSE.txt). Built by tools/build-voltline.sh */' \
  --file games/voltline/voltline.bundle.js
ls -l games/voltline/voltline.bundle.js
