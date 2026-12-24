#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 2 || ! -f "$1/Info.plist" || -e "$2" ]]; then
    echo 'Usage: bash run.sh <G3 TauriTavern.app> <new result.json>' >&2
    exit 2
fi
here="$(cd "$(dirname "$0")" && pwd -P)"
m2="$(cd "$1" && pwd -P)"
output="$2"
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
    rmdir "$state" 2>/dev/null || true
}
trap cleanup EXIT

for app in "$m2"; do
    [[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$app/Info.plist")" == "$bundle_id" ]]
    [[ "$(/usr/libexec/PlistBuddy -c 'Print CFBundleSupportedPlatforms:0' "$app/Info.plist")" == iPhoneSimulator ]]
done

if [[ "${VT_TRACE_MODE:-trace}" == trace ]]; then export VT_RWI_PROBE="$here/profile.py"; fi
GITHUB_OUTPUT='' VT_IOS_FRAME_MODE=diagnostic VT_IOS_SIM_RUST_LOG=warn bash "$here/../ci-ios/simulator.sh" "$m2" "$state" >/dev/null
read -r udid < "$state/udid"
socket="$(node -p 'require(process.argv[1]).pilotSocket' "$state/simulator.json")"
[[ "$socket" =~ ^/tmp/vtios\.[A-Za-z0-9]+/tauri-pilot-com\.tauritavern\.client\.sock$ ]]

reinstall() {
    xcrun simctl terminate "$udid" "$bundle_id" >/dev/null
    xcrun simctl uninstall "$udid" "$bundle_id" >/dev/null
    rm -f "$socket"
    xcrun simctl install "$udid" "$1" >/dev/null
    SIMCTL_CHILD_XDG_RUNTIME_DIR="${socket%/*}" SIMCTL_CHILD_RUST_LOG=warn \
        xcrun simctl launch "$udid" "$bundle_id" >/dev/null
    local deadline=$((SECONDS + 40))
    until [[ -S "$socket" ]]; do
        if (( SECONDS >= deadline )); then echo 'The new Simulator app did not start Pilot.' >&2; return 3; fi
        sleep 1
    done
}

# Keep one device for all four runs. Each install gets a new data path.
measure() {
    node "$here/benchmark.mjs" block "$1" "$state/simulator.json" "$2" > "$state/block-$2.json"
}
measure baseline 1
reinstall "$m2"
measure cached 2
reinstall "$m2"
measure cached 3
reinstall "$m2"
measure baseline 4
node - "$state"/block-{1,2,3,4}.json > "$output" <<'JS'
const fs=require('node:fs'),assert=require('node:assert/strict');
const rows=process.argv.slice(2).map(file=>JSON.parse(fs.readFileSync(file,'utf8')));
assert.deepEqual(rows.map(r=>r.variant),['baseline','cached','cached','baseline']);
for(const row of rows){
    assert.deepEqual(row.report.tokens,rows[0].report.tokens);
    assert.equal(row.vocabBytes,rows[0].vocabBytes);
    assert.equal(row.report.prep,undefined);
}
process.stdout.write(JSON.stringify(rows)+'\n');
JS
