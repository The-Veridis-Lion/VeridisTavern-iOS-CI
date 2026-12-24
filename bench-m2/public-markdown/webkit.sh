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
xcrun --sdk macosx clang -fobjc-arc -framework Foundation -framework AVFoundation -framework CoreGraphics -framework CoreVideo -framework CoreMedia "$here/read-video.m" -o "$RUNNER_TEMP/read-video"
xcrun simctl install "$udid" "$app"
data="$(xcrun simctl get_app_container "$udid" "$id" data)/Documents"
# The only app under test on this newly created simulator is the generated page.
# Wait for the video session, not just the simctl process, before launching.
movie="$RUNNER_TEMP/typing.mov"
python3 - "$udid" "$movie" "$data/x-webkit.json" "$id" <<'PY'
import pathlib, signal, subprocess, sys, time
udid, movie, report, app = sys.argv[1:]
log = pathlib.Path(movie + '.log')
with log.open('wb') as output:
    record = subprocess.Popen(['xcrun','simctl','io',udid,'recordVideo','--codec=h264',movie],
        stdin=subprocess.DEVNULL, stdout=output, stderr=subprocess.STDOUT)
    for i in range(180):
        if b'Recording started' in log.read_bytes() or record.poll() is not None:
            break
        time.sleep(0.5)
    assert record.poll() is None and b'Recording started' in log.read_bytes()
    subprocess.run(['xcrun','simctl','launch',udid,app],check=True)
    for i in range(360):
        if pathlib.Path(report).exists() or record.poll() is not None:
            break
        time.sleep(1)
    record.send_signal(signal.SIGINT)
    record.wait(timeout=90)
PY
"$RUNNER_TEMP/read-video" "$movie" >"$RUNNER_TEMP/counts"
node - "$data/x-webkit.json" "$RUNNER_TEMP/counts" "$RUNNER_TEMP/x-webkit.json" <<'JS'
const fs=require('node:fs');
const [source,frames,target]=process.argv.slice(2);
const d=require(source);
if(d.error)throw Error(d.error);
if(d.length!==12||!d.every(b=>b.seen&&b.same===14&&b.match===156&&b.ink.length===10&&b.idle.ink.length===10&&b.delivered.length===24&&b.writes.at(-1)[0]===12480))throw Error('incomplete');
const samples=fs.readFileSync(frames,'utf8').trim().split(/\n/).map(line=>JSON.parse(line));
const period=2**20;
for(const b of d.flatMap(r=>[r.idle,r])){
    b.screen=[];
    for(const [pts,w,h,value,ink] of samples){
        if(value<0)continue;
        const time=value+period*Math.round((b.wall-value)/period);
        if(time>=b.wall-350&&time<=b.endWall+150)b.screen.push([pts,time,...ink]);
    }
    console.log(b.variant,b.box,b.screen.length,b.screen[0]?.slice(2),b.screen.at(-1)?.slice(2));
}
console.log('All video frames',samples.length,samples[0].slice(1,3),'with clock',samples.filter(s=>s[3]>=0).length);
fs.writeFileSync(target,JSON.stringify(d));
if(!d.every(b=>b.screen.length>12&&b.idle.screen.length>12))throw Error('too few decoded timestamps');
JS
