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
app="$RUNNER_TEMP/Probe.app"
bundle=org.veridistavern.variables-probe
mkdir -p "$app"
cp bench.html "$app"
python3 - "$app" "$bundle" <<'PY'
import plistlib,sys
with open(sys.argv[1]+"/Info.plist","wb") as f:
    plistlib.dump(dict(CFBundleExecutable="Probe", CFBundleIdentifier=sys.argv[2],
                      CFBundleName="Probe", CFBundlePackageType="APPL",
                      CFBundleShortVersionString="1.0", CFBundleVersion="1",
                      MinimumOSVersion="17.0", UIDeviceFamily=[1], UILaunchScreen={},
                      CFBundleSupportedPlatforms=["iPhoneSimulator"],
                      UIApplicationSceneManifest=dict(UIApplicationSupportsMultipleScenes=False,
                          UISceneConfigurations={"UIWindowSceneSessionRoleApplication":[
                              dict(UISceneConfigurationName="Default", UISceneDelegateClassName="BenchScene")
                          ]})), f)
PY
xcrun --sdk iphonesimulator clang -fobjc-arc -target "$(uname -m)-apple-ios17.0-simulator" \
  -isysroot "$(xcrun --sdk iphonesimulator --show-sdk-path)" \
  -framework UIKit -framework Foundation -framework WebKit main.m -o "$app/Probe"
codesign --force --sign - --timestamp=none "$app"
id=$(xcrun simctl create History com.apple.CoreSimulator.SimDeviceType.iPhone-17 "$runtime")
trap 'xcrun simctl shutdown "$id" || true; xcrun simctl delete "$id" || true' EXIT
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$app"
data=$(xcrun simctl get_app_container "$id" "$bundle" data)
xcrun simctl launch "$id" "$bundle"
for ((i=0; i<150; i++)); do
    if [[ -s "$data/Documents/metrics.json" ]]; then break; fi
    sleep 1
done
python3 - "$data/Documents/metrics.json" <<'PY'
import json,statistics,sys
with open(sys.argv[1]) as f:
    report=json.load(f)
assert 'error' not in report, report
print("WK_INFO",report["userAgent"])
assert len(report["results"])==6
for r in report['results']:
    print('WK_RESULT ' + json.dumps(r,separators=(',',':')))
    assert len(r["pairs"])==12
    assert r["initial"]==(1001 if r["kind"] in ("objects","all") else 0)
    assert r["afterTail"]==(989 if r["kind"]=="objects" else 0)
    for k in ("openAndTail","copy","save","fullSave","combined"):
        print(r["kind"],k,*[statistics.median(p[i][k] for p in r["pairs"]) for i in [0,1]])
PY
