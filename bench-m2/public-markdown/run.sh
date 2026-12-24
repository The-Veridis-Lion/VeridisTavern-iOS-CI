#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 || ! -f "$1/Info.plist" || ! -f "$2/Info.plist" || -e "$3" ]]; then
    echo 'Usage: bash run.sh <G3 TauriTavern.app> <same G3 TauriTavern.app> <new result.json>' >&2
    exit 2
fi
here="$(cd "$(dirname "$0")" && pwd -P)"
m2="$(cd "$1" && pwd -P)"
after="$(cd "$2" && pwd -P)"
output="$3"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode_27.2.app/Contents/Developer}"
bundle_id=com.tauritavern.client
state="$(mktemp -d "${TMPDIR:-/tmp}/tt-markdown.XXXXXXXX")"
socket=''
udid=''

cleanup() {
    if [[ -s "$state/udid" ]]; then read -r udid < "$state/udid"; fi
    if [[ "$udid" =~ ^[0-9A-Fa-f-]{36}$ ]]; then
        xcrun simctl shutdown "$udid" >/dev/null 2>&1 || true
        xcrun simctl delete "$udid" >/dev/null 2>&1 || true
    fi
    if [[ "$socket" == /tmp/vtios.*/tauri-pilot-com.tauritavern.client.sock ]]; then
        rm -f "$socket"
        rmdir "${socket%/*}" 2>/dev/null || true
    fi
    rm -f "$state/generated.json" "$state/udid" "$state/simulator.json" "$state"/block-{1,2,3,4}.json
    rm -f "$state"/trace-{1,2,3,4}.{stop,ready,json}
    rmdir "$state" 2>/dev/null || true
}
trap cleanup EXIT

for app in "$m2" "$after"; do
    [[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")" == "$bundle_id" ]]
    [[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleSupportedPlatforms:0' "$app/Info.plist")" == iPhoneSimulator ]]
done

if [[ "${VT_TRACE_MODE:-trace}" == trace ]]; then export VT_RWI_PROBE="$here/profile.py"; fi
GITHUB_OUTPUT='' VT_IOS_FRAME_MODE=diagnostic VT_IOS_SIM_RUST_LOG=warn bash "$here/../ci-ios/simulator.sh" "$m2" "$state" >/dev/null
read -r udid < "$state/udid"
socket="$(node -p 'require(process.argv[1]).pilotSocket' "$state/simulator.json")"
[[ "$socket" =~ ^/tmp/vtios\.[A-Za-z0-9]+/tauri-pilot-com\.tauritavern\.client\.sock$ ]]

bash "$here/g16-native/run.sh" "$udid" "$state" node "$here/benchmark.mjs" block G3 "$state/simulator.json" 1 > "$state/block-1.json"
node - "$state/block-1.json" > "$output" <<'JS'
const fs=require('node:fs');
const row=JSON.parse(fs.readFileSync(process.argv[2],'utf8')),r=row.report;
const trusted=k=>r.drag.some(a=>a[0]===k && a[3]===1 && a[2]>0 && a[2]<r.stream);
if (!row.nativeDrive?.length || !trusted(10) || !trusted(11) || !trusted(12))throw Error('missing trusted drag over chat');
process.stdout.write(JSON.stringify([row])+'\n');
JS
