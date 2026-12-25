#!/usr/bin/env bash
# Build an device IPA for local signing from the prepared TauriTavern checkout.
set -euo pipefail

if [[ $# != 2 ]]; then
    echo 'Usage: bash bench-m2/ci-ios/build.sh <TauriTavern checkout> <output directory>' >&2
    exit 2
fi
if [[ "$(uname -s)" != Darwin || "$(uname -m)" != arm64 ]]; then
    echo 'This build requires an arm64 macOS runner.' >&2
    exit 2
fi

checkout="$(cd "$1" && pwd -P)"
mkdir -p "$2"
output="$(cd "$2" && pwd -P)"
apple="$checkout/src-tauri/crates/tauritavern/gen/apple"
[[ -f "$apple/tauritavern.xcodeproj/project.pbxproj" ]]

export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode_27.2.app/Contents/Developer}"
if [[ ! -d "$DEVELOPER_DIR" ]]; then
    echo 'Xcode 27.2 is missing. Use the arm64 xcode-27 runner or set DEVELOPER_DIR.' >&2
    exit 2
fi
sdk="$(xcrun --sdk iphoneos --show-sdk-version)"
if [[ "${sdk%%.*}" -lt 27 ]]; then
    echo "Need the iOS 27 SDK that builds the existing Apple host, found $sdk." >&2
    exit 2
fi
xcodebuild -version

cd "$checkout"
rustup target add aarch64-apple-ios
pnpm install --frozen-lockfile
export TAURITAVERN_IOS_POLICY_PROFILE=full
unset TAURITAVERN_SKIP_WEB_BUILD
bash scripts/ci/configure-mobile-http.sh enable ios
# Keep the installed app separate from TauriTavern. Do not change its API routes.
sed -i '' 's/com\.tauritavern\.client/com.veridistavern.client/g' \
    "$apple/tauritavern.xcodeproj/project.pbxproj" "$apple/../../tauri.conf.json"
# Keep BGTaskScheduler registration in sync with the identifier expanded by Xcode.
bg="$apple/../../src/platform/generation_background.rs"
sed -i '' 's/"com\.tauritavern\.client\.ai-generation"/"com.veridistavern.client.ai-generation"/' "$bg"
grep -Fq '"com.veridistavern.client.ai-generation"' "$bg"
node scripts/tauri-app.mjs --prepare-frontend ios build --ci \
    --target aarch64 --no-sign -- --locked

app="$(find "$apple/build" -type d -name 'TauriTavern.app' -print -quit)"
if [[ -z "$app" ]]; then
    source_ipa="$(find "$apple/build" -type f -name '*.ipa' -print -quit)"
    [[ -n "$source_ipa" ]]
    ditto -x -k "$source_ipa" "$output/expanded"
    app="$output/expanded/Payload/TauriTavern.app"
fi
bundle="$output/Payload/TauriTavern.app"
mkdir -p "$output/Payload"
ditto "$app" "$bundle"
info="$bundle/Info.plist"
plutil -replace CFBundleDisplayName -string VeridisTavern "$info"
plutil -replace CFBundleName -string VeridisTavern "$info"
test "$(plutil -extract CFBundleIdentifier raw "$info")" = com.veridistavern.client
test "$(plutil -extract CFBundleSupportedPlatforms.0 raw "$info")" = iPhoneOS
test "$(plutil -extract BGTaskSchedulerPermittedIdentifiers.0 raw "$info")" = 'com.veridistavern.client.ai-generation.*'
executable="$(plutil -extract CFBundleExecutable raw "$info")"
test "$(xcrun lipo -archs "$bundle/$executable")" = arm64
xcrun vtool -show-build "$bundle/$executable"
ipa="$output/VeridisTavern-G3-VT-Live-iPhone.ipa"
(cd "$output" && /usr/bin/zip -qry "$ipa" Payload)
shasum -a 256 "$ipa"
printf 'ipa=%s\n' "$ipa" >> "$GITHUB_OUTPUT"
