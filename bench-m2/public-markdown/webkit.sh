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
echo "$udid" > "$RUNNER_TEMP/udid"
pids() {
    /bin/ps -axww -o pid=,comm= | awk '/[[:space:]\/](com\.apple\.)?WebKit\.WebContent(\.Development)?$/ {print $1}' | sort
}
xcrun simctl install "$udid" "$app"
pids > "$RUNNER_TEMP/before.wk"
xcrun simctl launch "$udid" "$id"
data="$(xcrun simctl get_app_container "$udid" "$id" data)"
for ((i=0;i<180;i++));do
    if [[ -s "$data/Documents/warm" ]];then break; fi
    sleep 1
done
test -s "$data/Documents/warm"
echo 'Both warmup passes completed'
pids > "$RUNNER_TEMP/after.wk"
fresh="$(comm -13 "$RUNNER_TEMP/before.wk" "$RUNNER_TEMP/after.wk")"
sample="$RUNNER_TEMP/summary.json"
echo '[]' > "$sample"
if [[ "$fresh" =~ ^[0-9]+$ ]]; then
    node "$here/sample.mjs" "$fresh" "$data/Documents" "$sample" &
    pid=$!
else
    echo 'No unique new WebContent process'
fi
for ((i=0;i<300;i++));do
    if [[ -s "$data/Documents/x-webkit.json" ]];then
        if [[ -n "${pid:-}" ]];then wait "$pid" || echo 'No samples'; fi
        node - "$data/Documents/x-webkit.json" "$sample" "$RUNNER_TEMP/x-webkit.json" <<'JS'
const d=require(process.argv[2]),sample=require(process.argv[3]);
if(d.error)throw Error(d.error);
if(d.length!==16 || !d.every(b=>b.seen&&b.width&&b.same===14&&b.keys.length===36&&b.match===156&&b.moves.length===4))throw Error('missing sample');
for(const [i,b] of d.entries()){
    if(b.mode==='sample') b.cpu=sample[i%4]||null;
    if(b.mode==='flush' && b.flush.length!==78) throw Error('layout probes');
}
console.log(d.map(b=>[b.mode,b.optimized,b.elapsed,b.cpu?.status,b.moves.filter(m=>m[7]!=null).length]));
require('node:fs').writeFileSync(process.argv[4],JSON.stringify(d));
JS
        exit 0
    fi
    sleep 2
done
exit 1
