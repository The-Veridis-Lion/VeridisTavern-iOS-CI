#!/usr/bin/env bash
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd -P)"
app="$RUNNER_TEMP/Probe.app"
id=dev.veridis.synthetic
mkdir -p "$app"
cat > "$app/Info.plist" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Probe</string>
<key>CFBundleIdentifier</key><string>$id</string>
<key>CFBundleName</key><string>Probe</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>1.0</string>
<key>CFBundleVersion</key><string>1</string>
<key>MinimumOSVersion</key><string>16.0</string>
<key>UILaunchScreen</key><dict/>
<key>UIDeviceFamily</key><array><integer>1</integer></array>
</dict></plist>
EOF
xcrun --sdk iphonesimulator clang -fobjc-arc -target "$(uname -m)-apple-ios16.0-simulator" -framework UIKit -framework Foundation -framework WebKit "$here/Probe.m" -o "$app/Probe"
npm install --prefix "$RUNNER_TEMP/pkg" --no-audit --no-fund --ignore-scripts morphdom@2.7.8 dompurify@3.4.17 showdown@2.1.0
cp "$RUNNER_TEMP/pkg/node_modules/morphdom/dist/morphdom-umd.js" "$app/morphdom.js"
cp "$RUNNER_TEMP/pkg/node_modules/dompurify/dist/purify.min.js" "$app/purify.js"
cp "$RUNNER_TEMP/pkg/node_modules/showdown/dist/showdown.min.js" "$app/showdown.js"
node "$here/prepare.mjs" "$app" "tt/src/scripts/tauri/message/block-content.js"
node --check "$app/script.js"
codesign --force --sign - "$app"
udid="$(xcrun simctl create 'iOS prose' "$VT_IOS_SIM_DEVICE" "$VT_IOS_SIM_RUNTIME")"
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
xcrun simctl install "$udid" "$app"
xcrun simctl launch "$udid" "$id"
data="$(xcrun simctl get_app_container "$udid" "$id" data)"
for ((i=0;i<125;i++));do
    if [[ -s "$data/Documents/x-webkit.json" ]];then
        cp "$data/Documents/x-webkit.json" "$RUNNER_TEMP/x-webkit.json"
        node -e 'const d=require(process.argv[1]);if(d.error)throw Error(d.error);if(d.length!==8||!d.every(b=>b.seen&&b.width&&b.same===14&&b.keys.length===36))throw Error("missing sample"); console.log(d.map(b=>[b.host,b.reuse,b.kept,b.examined,b.calls,b.elapsed]))' "$RUNNER_TEMP/x-webkit.json"
        exit 0
    fi
    sleep 2
done
exit 1
