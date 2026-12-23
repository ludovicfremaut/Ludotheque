#!/usr/bin/env bash
# Installe l'app dans un simulateur iPhone, la lance deux fois et exécute scripts/app-check.js dedans.
# L'app de développement lit LUDO_CHECK et écrit le compte rendu (voir CapacitorView.swift).
set -euo pipefail
app=fr.letempsdunsite.ludotheque
sim=$(xcrun simctl list devices available -j | node -e '
  const { devices } = JSON.parse(require("fs").readFileSync(0));
  const all = Object.entries(devices).filter(([k]) => k.includes("iOS")).sort(([a], [b]) => b.localeCompare(a, "en", { numeric: true })).flatMap(([, d]) => d);
  const d = all.find((x) => /^iPhone.*Pro Max/.test(x.name)) ?? all.find((x) => /^iPhone/.test(x.name));
  console.error("Simulateur :", d.name); console.log(d.udid);')
mkdir -p captures
xcrun simctl boot "$sim" || true
xcrun simctl bootstatus "$sim" -b
xcrun simctl install "$sim" build-ios/Build/Products/Debug-iphonesimulator/App.app
report=$(xcrun simctl get_app_container "$sim" $app data)/tmp/ludo-check.json
for run in 1 2; do
  rm -f "$report"
  SIMCTL_CHILD_LUDO_CHECK=$(cat scripts/app-check.js) xcrun simctl launch --terminate-running-process "$sim" $app
  for _ in $(seq 90); do [ -s "$report" ] && break; sleep 1; done
  xcrun simctl io "$sim" screenshot "captures/iphone-$run.png"
  cat "$report"; echo
  node -e '
    const r = JSON.parse(require("fs").readFileSync(process.argv[1]));
    if (r.error) throw new Error(r.error);
    if (r.first !== (process.argv[2] === "1")) throw new Error("La collection n’a pas été gardée entre deux lancements");' "$report" $run
done
