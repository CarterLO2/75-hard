#!/bin/sh
# Runs the logic tests with macOS's built-in JavaScript engine. Nothing to install.
# Repeats them in several time zones because clock changes differ around the world.
cd "$(dirname "$0")/.." || exit 1
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
status=0
for tz in America/Chicago UTC Pacific/Auckland America/St_Johns Asia/Tokyo; do
  if out=$(TZ=$tz "$JSC" -m tests/run-jsc.js 2>&1) && echo "$out" | grep -q ' 0 failed'; then
    echo "$tz: $(echo "$out" | tail -1)"
  else
    echo "$tz:"; echo "$out" | grep -v '^ok' | cut -c1-600; status=1
  fi
done

# Every app file must be in the offline list, and the versions must agree.
if [ -f sw.js ]; then
  for f in index.html manifest.webmanifest css/*.css data/*.json js/*.js vendor/*/*.js vendor/*/*/*.js vendor/*/*/*.wasm icons/*.png; do
    grep -q "'./$f'" sw.js || { echo "Missing from the offline list in sw.js: $f"; status=1; }
  done
  for f in $(grep -o "'\./[^']*\.[a-z]*'" sw.js | tr -d "'"); do
    [ -f "$f" ] || { echo "sw.js lists a file that does not exist: $f"; status=1; }
  done
  a=$(sed -n "s/^const VERSION = '\(.*\)';/\1/p" sw.js)
  b=$(sed -n "s/^export const APP_VERSION = '\(.*\)';/\1/p" js/version.js)
  [ -n "$a" ] && [ "$a" = "$b" ] || { echo "Versions differ: sw.js '$a', js/version.js '$b'"; status=1; }
fi
[ $status = 0 ] && echo "All checks passed."
exit $status
