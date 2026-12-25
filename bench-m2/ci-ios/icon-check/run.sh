#!/bin/bash
set -eu
cd "$(dirname "$0")"
out="$RUNNER_TEMP/results"
mkdir -p "$out"
socket=$(mktemp -d /tmp/vtico.XXXXXX)
bundle=com.veridistavern.client
id=$(xcrun simctl create Icons com.apple.CoreSimulator.SimDeviceType.iPhone-17 com.apple.CoreSimulator.SimRuntime.iOS-27-2)
trap 'xcrun simctl shutdown "$id" || true; xcrun simctl delete "$id"' EXIT
xcrun simctl boot "$id"
xcrun simctl bootstatus "$id" -b
xcrun simctl install "$id" "$RUNNER_TEMP/client/TauriTavern.app"
SIMCTL_CHILD_XDG_RUNTIME_DIR="$socket" xcrun simctl launch "$id" "$bundle"
node check.mjs start "$id" "$socket" "$out"
echo 'Native app and six previews ready'
xcodebuild -project NativeInteraction.xcodeproj -scheme NativeInteraction \
    -destination "platform=iOS Simulator,id=$id" -parallel-testing-enabled NO \
    -derivedDataPath "$RUNNER_TEMP/derived" test CODE_SIGNING_ALLOWED=NO \
    >"$RUNNER_TEMP/test.log" 2>&1 &
testpid=$!
containers="$HOME/Library/Developer/CoreSimulator/Devices/$id/data/Containers/Data/Application"
tester=''
for i in {1..200}; do
    ready=$(find "$containers" -name ready -path '*/Documents/VTIcons/ready' -print -quit)
    if [[ -n "$ready" ]]; then tester=$(dirname "$ready"); break; fi
    kill -0 "$testpid" || break
    sleep 1
done
status=0
if [[ -n "$tester" ]]; then
    echo 'Home screen observer ready'
    node check.mjs cycle "$id" "$socket" "$out" "$tester" || status=$?
    wait "$testpid" || status=1
    find "$tester" -name '*.png' -exec cp {} "$out" \;
else
    echo 'XCTest observer not running. Checking the six choices and persistence through Pilot.'
    node check.mjs cycle "$id" "$socket" "$out" || status=$?
    status=1
fi
tail -30 "$RUNNER_TEMP/test.log"
exit "$status"
