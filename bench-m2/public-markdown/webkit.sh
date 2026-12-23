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
build=(xcrun xcodebuild -project "$here/gesture/NativeInteraction.xcodeproj" -scheme NativeInteraction
  -destination "platform=iOS Simulator,id=$udid" -derivedDataPath "$RUNNER_TEMP/build" -parallel-testing-enabled NO)
echo 'Build UI gesture test'
if ! "${build[@]}" build-for-testing >"$RUNNER_TEMP/build.log" 2>&1; then
  grep -i 'error:' "$RUNNER_TEMP/build.log" | tail -12; exit 1
fi
runner="$(find "$RUNNER_TEMP/build/Build/Products" -name 'NativeInteractionTests-Runner.app' -type d -print -quit)"
rid="$(/usr/libexec/PlistBuddy -c 'Print CFBundleIdentifier' "$runner/Info.plist")"
xcrun simctl install "$udid" "$app"
xcrun simctl launch "$udid" "$id"
data="$(xcrun simctl get_app_container "$udid" "$id" data)/Documents"
"${build[@]}" test-without-building </dev/null >"$RUNNER_TEMP/test.log" 2>&1 &
pid=$!
for ((i=0;i<180;i++));do
    if box="$(xcrun simctl get_app_container "$udid" "$rid" data 2>/dev/null)" && [[ -f "$box/Documents/waiting" ]]; then break; fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 1
done
if [[ ! -f "$box/Documents/waiting" ]];then tail -12 "$RUNNER_TEMP/test.log";exit 1;fi
for ((n=0;n<12;n++));do
    for ((i=0;i<260;i++));do
        if [[ -s "$data/arm$n" || -s "$data/x-webkit.json" ]];then break;fi
        if ! kill -0 "$pid" 2>/dev/null; then break; fi
        sleep 0.5
    done
    if [[ ! -f "$data/arm$n" ]]; then echo "No signal for gesture $n";tail -10 "$RUNNER_TEMP/test.log";exit 1;fi
    touch "$box/Documents/go$n"
    echo "Issued gesture $n"
done
wait "$pid" || { tail -12 "$RUNNER_TEMP/test.log";exit 1; }
for ((i=0;i<120;i++));do
    if [[ -s "$data/x-webkit.json" ]];then break; fi
    sleep 1
done
node - "$data/x-webkit.json" "$data/ticks.json" "$data/finger.json" "$RUNNER_TEMP/x-webkit.json" <<'JS'
const [d,ticks,points]=process.argv.slice(2,5).map(f=>require(f));
if(d.error)throw Error(d.error);
if(d.length!==12||!d.every(b=>b.seen&&b.same===14&&b.match===156&&b.keys.length===10&&b.delivered.length===24&&b.writes.at(-1)[0]===12480))throw Error('incomplete');
for(const b of d){
    b.native=ticks.filter(t=>t[0]>=b.calibration[0][0]-180 && t[0]<=b.endWall+100);
    b.finger=points.filter(t=>t[0]>=b.calibration[2][0] && t[0]<=b.endWall);
}
console.log(d.map(b=>[b.variant,b.elapsed,b.finger.length,b.touches.length,b.scrolls.length,b.yields.length]));
require('node:fs').writeFileSync(process.argv[5],JSON.stringify(d));
JS
