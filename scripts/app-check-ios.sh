#!/usr/bin/env bash
# Installe l'app dans un simulateur iPhone, la lance trois fois et exécute scripts/app-check.js puis app-check-offline.js dedans.
# L'app de développement lit LUDO_CHECK et écrit le compte rendu (voir CapacitorView.swift).
set -euo pipefail
log() { echo "[$(date +%T)] $*"; }
app=fr.letempsdunsite.ludotheque
sim=$(xcrun simctl list devices available -j | node -e '
  const { devices } = JSON.parse(require("fs").readFileSync(0));
  const all = Object.entries(devices).filter(([k]) => k.includes("iOS")).sort(([a], [b]) => b.localeCompare(a, "en", { numeric: true })).flatMap(([, d]) => d);
  const d = all.find((x) => /^iPhone \d+$/.test(x.name)) ?? all.find((x) => /^iPhone/.test(x.name));
  console.error("Simulateur :", d.name); console.log(d.udid);')
mkdir -p captures
log "démarrage du simulateur"
xcrun simctl boot "$sim" || true
xcrun simctl bootstatus "$sim" -b
log "installation"
xcrun simctl install "$sim" build-ios/Build/Products/Debug-iphonesimulator/App.app
report=$(xcrun simctl get_app_container "$sim" $app data)/tmp/ludo-check.json
# Au troisième lancement, le script coupe lui-même le réseau de la page : un simulateur n'a pas de mode avion.
for run in 1 2 3; do
  script=scripts/app-check.js
  [ $run = 3 ] && script=scripts/app-check-offline.js
  log "lancement $run"
  rm -f "$report"
  SIMCTL_CHILD_LUDO_CHECK=$(cat $script) xcrun simctl launch --terminate-running-process "$sim" $app
  for _ in $(seq 240); do [ -s "$report" ] && break; sleep 1; done
  log "capture"
  xcrun simctl io "$sim" screenshot "captures/iphone-$run.png"
  [ -s "$report" ] || { log "aucun compte rendu"; exit 1; }
  cat "$report"; echo
  node -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1]));
    if (r.error) throw new Error(r.error);
    if (process.argv[2] !== "3" && r.first !== (process.argv[2] === "1")) throw new Error("La collection n’a pas été gardée entre deux lancements");' "$report" $run
done
