#!/bin/bash
# SpicyMeal ERP - DEMO starter for a Mac. Double-click this file in Finder.
# The first time, macOS may ask whether to open it: choose Open (or right-click the file and choose Open).
cd "$(dirname "$0")" || exit 1
printf '\033]0;SpicyMeal ERP - DEMO (sample data)\007'

finish() { echo; read -r -p "  Press Return to close this window. " _; exit "$1"; }

echo
echo "  SpicyMeal ERP - DEMO with sample data"
echo "  -------------------------------------"
echo "  Everything here is made-up TEST data. It is kept in its own folder (data/demo)"
echo "  and never mixes with your real data."
echo

# A window opened by a double-click does not always know where Homebrew keeps Node.js.
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"

if ! command -v node >/dev/null 2>&1; then
  echo "  Node.js is not installed yet."
  echo "  Please install the LTS version from https://nodejs.org and then double-click this file again."
  finish 1
fi
if ! node -e "const [a,b]=process.versions.node.split('.').map(Number);process.exit(a>22||(a===22&&b>=13)?0:1)"; then
  echo "  Your Node.js is too old (this system needs version 22.13 or newer)."
  echo "  Please install the LTS version from https://nodejs.org and then double-click this file again."
  finish 1
fi

export DB_FILE="$PWD/data/demo/wms.db"
export PORT=3001
export HOST=127.0.0.1   # the demo has one shared password, so it answers on this computer only

if command -v lsof >/dev/null 2>&1 && lsof -nP -iTCP:3001 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "  The demo is already running in another window. Opening it in your browser..."
  open "http://127.0.0.1:3001" >/dev/null 2>&1
  finish 0
fi

if [ ! -f "data/demo/wms.db" ]; then
  echo "  The sample data can be written in English or in Arabic (names, messages, notes)."
  echo "  يمكن كتابة البيانات التجريبية بالإنجليزية أو بالعربية (الأسماء والرسائل والملاحظات)."
  read -r -p "  Type A for Arabic, or just press Return for English: " demo_lang
  case "$demo_lang" in a|A|ع*) export DEMO_LANG=ar; echo "  Arabic sample data / بيانات عربية";; *) echo "  English sample data";; esac
  echo "  Loading the sample data - this happens only the first time..."
  if ! DEMO_LOGIN=1 node --disable-warning=ExperimentalWarning scripts/demo.js; then
    rm -f data/demo/wms.db*
    echo
    echo "  The sample data could not be loaded. Send a screenshot of this window."
    finish 1
  fi
fi

echo
[ -f "data/demo/demo-logins.txt" ] && cat "data/demo/demo-logins.txt"
echo "  (This list is also saved in data/demo/demo-logins.txt)"
echo
echo "  To start the demo again from scratch, close this window, delete the folder"
echo "  data/demo and double-click this file again."
echo
echo "  Starting... your browser will open in a few seconds at http://127.0.0.1:3001"
echo "  Keep this window open while you look around. Close it to stop."
echo
( sleep 3; open "http://127.0.0.1:3001" ) >/dev/null 2>&1 &
node --disable-warning=ExperimentalWarning src/server.js
echo
echo "  The demo stopped. If you saw an error above, send a screenshot of this window."
finish 0
