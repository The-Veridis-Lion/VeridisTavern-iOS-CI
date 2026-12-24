#!/usr/bin/env bash
# bash run.sh "$udid" "$state" node "$here/benchmark.mjs" block G3 "$state/simulator.json" 1
# On the first nonempty loopback chunk write '1' to process.env.G16_GO.
# XCTest command times are not touch times. Only count trusted in-page touches.
set -euo pipefail
[[ $# -ge 3 && -d "$2" && -n "${PACKAGE_READS:-}" ]] || exit 2
here="$(cd "$(dirname "$0")" && pwd -P)"
udid="$1"
state="$(cd "$2" && pwd -P)"
shift 2
tmp="$(mktemp -d "${TMPDIR:-/tmp}/g16-drag.XXXXXXXX")"
export G16_GO="$state/g16-go"
runner=''
docs=''
cleanup() {
    if [[ -n "$docs" ]]; then printf 1 > "$docs/g16-stop" 2>/dev/null || true; fi
    if [[ -n "$runner" ]]; then kill "$runner" 2>/dev/null || true; fi
    if [[ -L "$G16_GO" ]]; then unlink "$G16_GO"; fi
}
trap cleanup EXIT

build=(xcrun xcodebuild -project "$here/NativeInteraction.xcodeproj" -scheme NativeInteraction
  -destination "platform=iOS Simulator,id=$udid" -derivedDataPath "$tmp/build" -parallel-testing-enabled NO)
if ! "${build[@]}" build-for-testing >"$tmp/build.log" 2>&1; then echo 11 >&2; exit 11; fi
app="$(find "$tmp/build/Build/Products" -type d -name NativeInteractionTests-Runner.app -print -quit)"
[[ -n "$app" ]] || { echo 12 >&2; exit 12; }
bundle="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$app/Info.plist")"
touch "$tmp/start"
"${build[@]}" test-without-building </dev/null >"$tmp/test.log" 2>&1 &
runner=$!
for ((n=0;n<150;n++)); do
    if ! kill -0 "$runner" 2>/dev/null; then break; fi
    if dir="$(xcrun simctl get_app_container "$udid" "$bundle" data 2>/dev/null)" &&
       [[ -s "$dir/Documents/g16-ready" && "$dir/Documents/g16-ready" -nt "$tmp/start" ]]; then
        docs="$dir/Documents"
        break
    fi
    sleep 2
done
if [[ -z "$docs" ]]; then
    printf 'Driver not ready. Did XCTest start, miss the runner, report a launch error, or time out?\n' >&2
    for marker in 'Test Case' 'NotFound' 'Failed to launch' 'timed out'; do
        grep -ic "$marker" "$tmp/test.log" >&2 || true
    done
    exit 13
fi
ln -s "$docs/g16-go" "$G16_GO"
# Return the already launched fixture to the foreground after Runner startup.
socket="$(node -p 'require(process.argv[1]).pilotSocket' "$state/simulator.json")"
SIMCTL_CHILD_XDG_RUNTIME_DIR="${socket%/*}" SIMCTL_CHILD_RUST_LOG=warn \
    xcrun simctl launch "$udid" com.tauritavern.client >/dev/null
"$@" >"$tmp/row.json"
[[ -s "$G16_GO" ]] || { echo 17 >&2; exit 17; }
cp "$docs/g16-touches.json" "$tmp/touches.json"
printf 1 > "$docs/g16-stop"
docs=''
status=0
wait "$runner" || status=$?
runner=''
node - "$tmp/row.json" "$tmp/touches.json" "$PACKAGE_READS" "$status" <<'JS'
const fs=require('node:fs');
const [file,receipt,output,code]=process.argv.slice(2);
const load=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const row=load(file),rows=load(output),events=load(receipt);
if(!rows.length||JSON.stringify(rows.at(-1))!==JSON.stringify(row))process.exit(14);
if(!Array.isArray(events)||events.length>4||!events.every((a,i)=>Array.isArray(a)&&a.length===3&&
    a.every(Number.isSafeInteger)&&a[0]===i&&a[2]>=a[1]))process.exit(15);
row.nativeDrive=events;
row.nativeStatus=Number(code);
rows[rows.length-1]=row;
fs.writeFileSync(output,JSON.stringify(rows)+'\n');
process.stdout.write(JSON.stringify(row)+'\n');
JS
[[ "$status" == 0 ]] || { echo 16 >&2; exit 16; }
