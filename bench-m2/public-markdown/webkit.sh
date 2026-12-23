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
xcrun --sdk iphonesimulator clang -fobjc-arc -target "$(uname -m)-apple-ios16.0-simulator" -framework QuartzCore -framework UIKit -framework Foundation -framework WebKit "$here/Probe.m" -o "$app/Probe"
npm install --prefix "$RUNNER_TEMP/pkg" --no-audit --no-fund --ignore-scripts morphdom@2.7.8 dompurify@3.4.17 showdown@2.1.0
cp "$RUNNER_TEMP/pkg/node_modules/morphdom/dist/morphdom-umd.js" "$app/morphdom.js"
cp "$RUNNER_TEMP/pkg/node_modules/dompurify/dist/purify.min.js" "$app/purify.js"
cp "$RUNNER_TEMP/pkg/node_modules/showdown/dist/showdown.js" "$app/showdown.js"
node "$here/prepare.mjs" "$app" "tt/src/scripts/tauri/message/block-content.js"
node --check "$app/script.js"
codesign --force --sign - "$app"
udid="$(xcrun simctl create 'iOS prose' "$VT_IOS_SIM_DEVICE" "$VT_IOS_SIM_RUNTIME")"
xcrun simctl boot "$udid"
xcrun simctl bootstatus "$udid" -b
echo "$udid" > "$RUNNER_TEMP/udid"
xcrun simctl spawn "$udid" defaults write com.apple.webinspectord RemoteInspectorEnabled -int 1
xcrun simctl spawn "$udid" defaults read com.apple.webinspectord RemoteInspectorEnabled
xcrun simctl spawn "$udid" notifyutil -p com.apple.webinspectord.enabled || true
if ! python3 -u "$here/profile.py" probe "$udid"; then
    echo 'No Inspector reply on first boot, restarting just this new simulator'
    xcrun simctl shutdown "$udid"
    xcrun simctl boot "$udid"
    xcrun simctl bootstatus "$udid" -b
    xcrun simctl spawn "$udid" defaults write com.apple.webinspectord RemoteInspectorEnabled -int 1
    xcrun simctl spawn "$udid" notifyutil -p com.apple.webinspectord.enabled || true
    python3 -u "$here/profile.py" probe "$udid" || true
fi
xcrun simctl install "$udid" "$app"
xcrun simctl launch "$udid" "$id"
data="$(xcrun simctl get_app_container "$udid" "$id" data)"
for ((i=0;i<180;i++));do
    if [[ -s "$data/Documents/warm" ]];then break; fi
    sleep 1
done
test -s "$data/Documents/warm"
echo 'Both warmup passes completed'
python3 -u "$here/profile.py" "$RUNNER_TEMP/trace.json" &
pid=$!
for ((i=0;i<250;i++));do
    if [[ -s "$data/Documents/x-webkit.json" ]];then
        touch "$RUNNER_TEMP/trace.stop"
        wait "$pid"
        node - "$data/Documents/x-webkit.json" "$RUNNER_TEMP/trace.json" "$RUNNER_TEMP/x-webkit.json" "$data/Documents/ticks.json" <<'JS'
const d=require(process.argv[2]),trace=require(process.argv[3]);
if(d.error)throw Error(d.error);
if(d.length!==12||!d.every(b=>b.seen&&b.width&&b.same===14&&b.keys.length===36&&b.match===156&&b.delivered.length===78&&b.writes.at(-1)[0]===12480&&b.moves.length===12))throw Error('missing sample');
const ticks=require(process.argv[5]);
if(!ticks.length||new Set(d.map(b=>b.lastDOM)).size!==1)throw Error("missing observations");
for(const b of d){
    b.native=ticks.filter(t=>t[0]>=b.calibration[0][0]-180 && t[0]<=b.endWall+200);
    b.clock=[trace.status,trace.skew];
    b.timeline=(trace.events||[]).filter(([a,z])=>z>=b.begin && a<=b.begin+b.elapsed);
}
console.log(trace.status,d.map(b=>[b.optimized,b.elapsed,b.timeline.length,b.match]));
require('node:fs').writeFileSync(process.argv[4],JSON.stringify(d));
JS
        exit 0
    fi
    sleep 2
done
exit 1
