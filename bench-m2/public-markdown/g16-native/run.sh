#!/usr/bin/env bash
# One simulator and one idb companion, with a fresh worker per install.
# An installed app is already foregrounded. Only the station writes G16_GO.
set -euo pipefail
[[ $# -eq 6 && -d "$2" && -f "$4/Info.plist" && -f "$6/Info.plist" && -n "${PACKAGE_READS:-}" ]] || exit 2
here="$(cd "$(dirname "$0")" && pwd -P)"
udid="$1"
state="$(cd "$2" && pwd -P)"
pilot="$3"
after="$4"
bundle_id="$5"
tmp="$(mktemp -d /tmp/g16-hid.XXXXXXXX)"
export G16_GO="$state/g16-go"
socket="$tmp/hid.sock"
companion=''
worker=''
cleanup() {
    if [[ -n "$worker" ]]; then kill "$worker" 2>/dev/null || true; fi
    if [[ -n "$companion" ]]; then kill "$companion" 2>/dev/null || true; fi
    rm -f "$G16_GO" "$G16_GO.xy"
}
trap cleanup EXIT
fail() { echo "$1" >&2; exit "$1"; }

# Same arm64 idb pair as the existing simulator HID driver.
base=https://github.com/meta/idb/releases/download/v1.7.8
wheel=fb_idb-1.7.8-py3-none-any.whl
archive=idb-companion.macos-arm64.tar.gz
fetch() {
    curl -fsSL --retry 2 --max-time 90 "$base/$1" -o "$tmp/$1" >>"$tmp/install.log" 2>&1 || fail 21
    [[ "$(shasum -a 256 "$tmp/$1" | awk '{print $1}')" == "$2" ]] || fail 22
}
fetch "$archive" 44369a2df0b62e3a1764de61bd09280999c7e9b27ea8f20bff1ea3a9db0302a2
fetch "$wheel" ed8557a4c54ffee53006c1fe63f070cda567949312ab24be56faf987c5a3d04b
mkdir "$tmp/companion"
tar -xzf "$tmp/$archive" -C "$tmp/companion" >>"$tmp/install.log" 2>&1 || fail 23
python_bin="$(command -v python3.14 || command -v python3.13 || command -v python3)" || fail 24
"$python_bin" -m venv "$tmp/venv" >>"$tmp/install.log" 2>&1 || fail 24
python_bin="$tmp/venv/bin/python"
"$python_bin" -m pip --disable-pip-version-check install --only-binary=:all: --index-url https://pypi.org/simple \
    "$tmp/$wheel" >>"$tmp/install.log" 2>&1 || fail 25
IDB_COMPANION_TMPDIR="$tmp" "$tmp/companion/idb_companion" --udid "$udid" --grpc-domain-sock "$socket" \
    </dev/null >"$tmp/companion.log" 2>&1 &
companion=$!
deadline=$((SECONDS + 25))
until [[ -S "$socket" ]]; do
    if (( SECONDS >= deadline )) || ! kill -0 "$companion" 2>/dev/null; then fail 26; fi
    sleep 0.1
done

reinstall() {
    xcrun simctl terminate "$udid" "$bundle_id" >/dev/null
    xcrun simctl uninstall "$udid" "$bundle_id" >/dev/null
    rm -f "$pilot"
    xcrun simctl install "$udid" "$1" >/dev/null
    SIMCTL_CHILD_XDG_RUNTIME_DIR="${pilot%/*}" SIMCTL_CHILD_RUST_LOG=warn \
        xcrun simctl launch "$udid" "$bundle_id" >/dev/null
    local deadline=$((SECONDS + 40))
    until [[ -S "$pilot" ]]; do
        if (( SECONDS >= deadline )); then echo 'The new Simulator app did not start Pilot.' >&2; return 3; fi
        sleep 1
    done
}

measure() {
    local status
    # The previous worker has exited. Never reuse its go signal or receipts.
    rm -f "$G16_GO" "$G16_GO.xy" "$tmp/ready" "$tmp/touches.json"
    "$python_bin" "$here/drag.py" "$socket" "$udid" "$G16_GO" </dev/null >"$tmp/worker.log" 2>&1 &
    worker=$!
    deadline=$((SECONDS + 20))
    until [[ -f "$tmp/ready" ]]; do
        if ! kill -0 "$worker" 2>/dev/null; then wait "$worker" || fail "$?"; fail 27; fi
        if (( SECONDS >= deadline )); then fail 27; fi
        sleep 0.1
    done
    node "$here/../benchmark.mjs" block "$1" "$state/simulator.json" "$2" >"$tmp/row.json"
    [[ -s "$G16_GO" ]] || fail 17
    status=0
    wait "$worker" || status=$?
    worker=''
    node - "$tmp/row.json" "$tmp/touches.json" "$PACKAGE_READS" "$status" > "$state/block-$2.json" <<'JS'
const fs=require('node:fs');
const [file,receipt,output,code]=process.argv.slice(2);
const load=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const row=load(file),rows=load(output),events=load(receipt);
if(!rows.length||JSON.stringify(rows.at(-1))!==JSON.stringify(row))process.exit(14);
if(!Array.isArray(events)||events.length>2||!events.every((a,i)=>Array.isArray(a)&&a.length===3&&
    a.every(Number.isSafeInteger)&&a[0]===i&&a[2]>=a[1]&&(!i||events[i-1][2]<=a[1])))process.exit(15);
row.nativeDrive=events;
row.nativeStatus=Number(code);
rows[rows.length-1]=row;
fs.writeFileSync(output,JSON.stringify(rows)+'\n');
process.stdout.write(JSON.stringify(row)+'\n');
JS
}

# Check touch coverage only after both orders have been saved to PACKAGE_READS.
measure G21 1
reinstall "$after"
measure G24 2
reinstall "$after"
measure G24 3
reinstall "$6"
measure G21 4
