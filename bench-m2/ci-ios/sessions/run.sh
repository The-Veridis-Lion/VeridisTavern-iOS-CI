#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
if [[ -d /Applications/Xcode_26.3.app ]]; then
  export DEVELOPER_DIR=/Applications/Xcode_26.3.app/Contents/Developer
fi
export ST_DIR="$GITHUB_WORKSPACE/stock"
export VT_PROOF="$GITHUB_WORKSPACE/evidence"
mkdir -p "$VT_PROOF"
case "$1" in
prepare)
runtime=$(xcrun simctl list runtimes -j | python3 -c '
import json,sys
a=[r for r in json.load(sys.stdin)["runtimes"] if ".iOS-" in r["identifier"] and r["isAvailable"]]
print(max(a,key=lambda r:tuple(map(int,r["version"].split("."))))["identifier"])
')
export VT_RUNTIME="$runtime"
echo "Runtime $runtime $(uname -m)"
xcodebuild -version
app="$RUNNER_TEMP/Stock.app"
mkdir -p "$app"
node runner.mjs prepare "$app"
node --check "$app/test.js"
cat >"$app/Info.plist" <<'PLIST'
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleIdentifier</key><string>org.example.StockChatLab</string>
<key>CFBundleExecutable</key><string>Stock</string>
<key>CFBundleName</key><string>Stock</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleVersion</key><string>1</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleSupportedPlatforms</key><array><string>iPhoneSimulator</string></array>
<key>UIDeviceFamily</key><array><integer>1</integer></array>
<key>LSRequiresIPhoneOS</key><true/>
<key>MinimumOSVersion</key><string>17.0</string>
<key>UILaunchScreen</key><dict/>
<key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
</dict></plist>
PLIST
xcrun --sdk iphonesimulator swiftc -parse-as-library -swift-version 5 -target "$(uname -m)-apple-ios17.0-simulator" -sdk "$(xcrun --sdk iphonesimulator --show-sdk-path)" Stock.swift -o "$app/Stock"
codesign -s - "$app"
id=$(xcrun simctl create Comparison com.apple.CoreSimulator.SimDeviceType.iPhone-17 "$runtime")
echo "SESSION_DEVICE=$id" >> "$GITHUB_ENV"
echo "VT_RUNTIME=$runtime" >> "$GITHUB_ENV"
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$RUNNER_TEMP/client/TauriTavern.app"
xcrun simctl install "$id" "$app"
;;
vt)
id="$SESSION_DEVICE"
status=0
socket=$(mktemp -d /tmp/vtbench.XXXXXX)
SIMCTL_CHILD_XDG_RUNTIME_DIR="$socket" xcrun simctl launch "$id" com.veridistavern.client
node runner.mjs vt "$socket" || status=1
xcrun simctl io "$id" screenshot "$VT_PROOF/vt.png" || true
xcrun simctl terminate "$id" com.veridistavern.client || true
exit "$status"
;;
stock)
id="$SESSION_DEVICE"
status=0
(
    cd "$ST_DIR"
    exec node server.js --listen=false --dataRoot "$RUNNER_TEMP/synthetic" --port 18791 --browserLaunchEnabled=false --requestProxyEnabled=false
) >"$RUNNER_TEMP/stock.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true' EXIT
for i in {1..120}; do
    if curl -fs http://127.0.0.1:18791/csrf-token >/dev/null; then break; fi
    if ! kill -0 "$pid"; then tail -40 "$RUNNER_TEMP/stock.log"; exit 1; fi
    sleep 1
done
curl -fsS http://127.0.0.1:18791/csrf-token >/dev/null
xcrun simctl launch "$id" org.example.StockChatLab
doc=$(xcrun simctl get_app_container "$id" org.example.StockChatLab data)
node runner.mjs st "$doc/Documents/stock.json" || status=1
xcrun simctl io "$id" screenshot "$VT_PROOF/stock.png" || true
xcrun simctl terminate "$id" org.example.StockChatLab || true
exit "$status"
;;
finish)
xcrun simctl shutdown "$SESSION_DEVICE" || true
xcrun simctl delete "$SESSION_DEVICE" || true
;;
*) exit 2;;
esac
