#!/usr/bin/env bash
set -euo pipefail

if [[ $# != 3 || ! -f "$1/Info.plist" || ! -f "$2/Info.plist" || -e "$3" ]]; then
    echo 'Usage: bash run.sh <G21 TauriTavern.app> <G24 TauriTavern.app> <new result.json>' >&2
    exit 2
fi
here="$(cd "$(dirname "$0")" && pwd -P)"
m2="$(cd "$1" && pwd -P)"
after="$(cd "$2" && pwd -P)"
output="$3"
[[ ! "$m2" -ef "$after" ]] || { echo 'Expected two distinct Simulator apps' >&2; exit 2; }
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

bash "$here/g16-native/run.sh" "$udid" "$state" "$socket" "$after" "$bundle_id" "$m2"
node - "$state"/block-{1,2,3,4}.json > "$output" <<'JS'
const fs=require('node:fs'),assert=require('node:assert/strict');
const rows=process.argv.slice(2).map(file=>JSON.parse(fs.readFileSync(file,'utf8')));
assert.deepEqual(rows.map(r=>r.variant),['G21','G24','G24','G21']);
// Count one trusted, single-finger chat gesture per driver command, not
// document duplicates or synthetic writes. Keep incomplete rows for diagnosis.
for(const {variant,nativeStatus:status,nativeDrive:commands,report:r} of rows){
    let finger,top,starts=0,complete=0,observed=0;
    const linked=new Set();
    for(const [k,,tick,a,b,c,y,,wall] of r.drag){
        if(k===1 || k===3){
            if(finger && k===1 && c===1 && a<top)finger.up=true;
            top=k===1?a:c;
            continue;
        }
        if(k<10 || k>13 || a!==1)continue;
        if(!(tick>0 && tick<r.stream)){finger=null;continue;}
        if(k===10){
            starts++;
            const matches=commands.filter(([,lo,hi])=>lo<=wall && wall<=hi);
            // WebKit's touch identifier may be negative. Compare by equality.
            finger=b===1 ? {id:c,y,prior:top,command:matches.length===1?matches[0][0]:null}:null;
        }else if(finger){
            if(k===11 && b===1 && c===finger.id){
                if(y-finger.y>5)finger.moved=true;
                continue;
            }
            if(k===12 && !b && c===finger.id && finger.moved){
                complete++;
                if(finger.command!==null)linked.add(finger.command);
                if(finger.prior!==undefined && finger.up)observed++;
            }
            finger=null;
        }
    }
    console.error(variant,'HID status/commands/starts/complete/linked/scrolls',status,commands.length,starts,complete,linked.size,observed);
    if(status!==0 || commands.length!==2 || starts!==2 || complete!==2 || linked.size!==2 || observed!==2)
        process.exitCode=1;
}
process.stdout.write(JSON.stringify(rows)+'\n');
JS
