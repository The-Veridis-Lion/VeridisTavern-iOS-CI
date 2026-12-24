#!/usr/bin/env bash
set -euo pipefail

if xcrun simctl list runtimes available | grep -Fq 'com.apple.CoreSimulator.SimRuntime.iOS-16-4'; then
    exit 0
fi
if ! xcodebuild -downloadPlatform iOS -buildVersion 16.4 >"$RUNNER_TEMP/ios16-runtime.log" 2>&1; then
    tail -c 640 "$RUNNER_TEMP/ios16-runtime.log" >&2
    image="$RUNNER_TEMP/iOS_16.4_Simulator_Runtime.dmg"
    curl --fail --location --silent --show-error --max-time 540 \
        'https://download.developer.apple.com/Developer_Tools/iOS_16.4_Simulator_Runtime/iOS_16.4_Simulator_Runtime.dmg' -o "$image"
    hdiutil imageinfo "$image" >/dev/null
    xcrun simctl runtime add "$image"
fi
