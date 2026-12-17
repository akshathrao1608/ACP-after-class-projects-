#!/bin/sh
# Copy the working folder into the git checkout (deleting files removed here), then stage everything.
set -e
R=/Users/akshathrao/Documents/ACP-after-class-projects-/game-arcade
cd "/Users/akshathrao/Documents/game project"
for d in games assets css js tools tests; do
  [ -d "$d" ] && rsync -a --delete --exclude='.DS_Store' --exclude='node_modules' "$d/" "$R/$d/"
done
rsync -a --exclude='.claude' --exclude='.DS_Store' --exclude='node_modules' --exclude='games' --exclude='assets' --exclude='css' --exclude='js' --exclude='tools' --exclude='tests' ./ "$R/"
cd "$R"
sed -i '' 's/^game project\/$/game-arcade\//' README.md
git add -A -- . ':!../.claude'
git status --short
