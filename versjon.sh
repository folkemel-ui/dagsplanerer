#!/bin/sh
# Skriver kontrollsummen for hver fil inn i sw.js, ut fra det som er lagt til i git.
# Kjøres av seg selv før hver commit (.git/hooks/pre-commit). Med «sjekk» bare kontrolleres det.
cd "$(git rev-parse --show-toplevel)" || exit 1
LIST=$(
  sum() { git show ":$1" | openssl dgst -sha256 -binary | openssl base64 -A; }
  echo "  './': 'sha256-$(sum index.html)',"
  for f in style.css $(git show :index.html | sed -n 's/.*<script src="\([^"]*\)".*/\1/p') manifest.webmanifest icons/icon-192.png; do
    echo "  '$f': 'sha256-$(sum "$f")',"
  done
)
NAME=$(printf %s "$LIST" | openssl dgst -sha256 | sed 's/.* //' | cut -c1-12)
NEW=$(LIST="$LIST" NAME="$NAME" awk '
  /^const FILES = \{/ { print; print ENVIRON["LIST"]; skip = 1; next }
  skip && /^\};/ { skip = 0 }
  skip { next }
  /^const CACHE = / { print "const CACHE = \x27dagsplanerer-" ENVIRON["NAME"] "\x27;"; next }
  { print }' sw.js)
if [ "$1" = sjekk ]; then [ "$NEW" = "$(cat sw.js)" ] || { echo 'sw.js er utdatert'; exit 1; }; exit; fi
printf '%s\n' "$NEW" > sw.js
git add sw.js
