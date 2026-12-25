#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ -d /Applications/Xcode_26.3.app ]]; then
    export DEVELOPER_DIR=/Applications/Xcode_26.3.app/Contents/Developer
fi
xcodebuild -version
runtime=$(xcrun simctl list runtimes -j | python3 -c '
import json,sys
available = [r for r in json.load(sys.stdin)["runtimes"] if ".iOS-" in r["identifier"] and r["isAvailable"]]
print(max(available, key=lambda r: tuple(map(int, r["version"].split("."))))["identifier"])
')
echo "Runtime $runtime, $(uname -m)"
export VT_RUNTIME="$runtime"
export VT_PROOF="$GITHUB_WORKSPACE/evidence"
mkdir -p "$VT_PROOF"
socket=$(mktemp -d /tmp/vtopen.XXXXXX)
id=$(xcrun simctl create History com.apple.CoreSimulator.SimDeviceType.iPhone-17 "$runtime")
trap 'xcrun simctl shutdown "$id" || true; xcrun simctl delete "$id" || true' EXIT
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$RUNNER_TEMP/client/TauriTavern.app"
SIMCTL_CHILD_XDG_RUNTIME_DIR="$socket" xcrun simctl launch "$id" com.veridistavern.client
node smoke.mjs "$socket"
xcrun simctl io "$id" screenshot "$VT_PROOF/reopened.png"
