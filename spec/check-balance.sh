#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
jar="${TLA2TOOLS:-$HOME/.cache/tla2tools/tla2tools.jar}"
test -f "$jar" || { echo "Set TLA2TOOLS to tla2tools.jar" >&2; exit 2; }
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
lean spec/Balance.lean
for variant in base discount; do
  node tools/balance/model.ts "$work/Balance.cfg" "$variant"
  java -XX:+UseParallelGC -cp "$jar" tlc2.TLC -noGenerateSpecTE -workers 1 -metadir "$work/states-$variant" -config "$work/Balance.cfg" spec/Balance.tla
done
node tools/balance/lab.ts "$@"
