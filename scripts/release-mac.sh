#!/bin/bash
# Builds the DMG offered on the website.
#   scripts/release-mac.sh             signed and notarized, opens without a warning
#   scripts/release-mac.sh --unsigned  ad hoc signature, macOS asks for an approval
# Credentials come from .env, see .env.example.
set -euo pipefail
cd "$(dirname "$0")/.."
[ -f .env ] && { set -a; . ./.env; set +a; }

signed=true
[ "${1:-}" = "--unsigned" ] && signed=false

if $signed; then
  : "${APPLE_SIGNING_IDENTITY:=$(security find-identity -v -p codesigning |
    sed -n 's/.*"\(Developer ID Application: .*\)"/\1/p' | head -1)}"
  if [ -z "$APPLE_SIGNING_IDENTITY" ]; then
    echo "No Developer ID Application certificate in the keychain (docs/release.md)." >&2
    exit 1
  fi
  : "${APPLE_ID:?missing in .env}" "${APPLE_PASSWORD:?missing in .env}" "${APPLE_TEAM_ID:?missing in .env}"
  export APPLE_SIGNING_IDENTITY APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID
else
  # Otherwise Tauri would pick them up and try to notarize.
  unset APPLE_SIGNING_IDENTITY APPLE_ID APPLE_PASSWORD APPLE_TEAM_ID
fi

# Signs updates, unrelated to Apple. Losing it means no installed app can be
# updated any more: keep a copy somewhere safe.
key=${GHOSTNOTE_UPDATE_KEY:-$HOME/.tauri/ghostnote.key}
[ -f "$key" ] || { echo "Update key not found: $key (docs/release.md)." >&2; exit 1; }
export TAURI_SIGNING_PRIVATE_KEY="$key" TAURI_SIGNING_PRIVATE_KEY_PASSWORD="${GHOSTNOTE_UPDATE_KEY_PASSWORD:-}"

bundle=src-tauri/target/release/bundle
rm -f "$bundle"/dmg/*.dmg
pnpm tauri build --ci --bundles app,dmg --config '{"bundle":{"createUpdaterArtifacts":true}}'
version=$(node -e "process.stdout.write(require('./src-tauri/tauri.conf.json').version)")
dmg=$(ls "$bundle"/dmg/Ghostnote_"$version"_*.dmg)
app="$bundle/macos/Ghostnote.app"

if $signed; then
  # Tauri notarizes the app; the disk image needs its own ticket.
  xcrun notarytool submit "$dmg" --wait \
    --apple-id "$APPLE_ID" --password "$APPLE_PASSWORD" --team-id "$APPLE_TEAM_ID"
  xcrun stapler staple "$dmg"
  xcrun stapler validate "$dmg"
  spctl --assess --type open --context context:primary-signature --verbose "$dmg"
fi
mount=$(mktemp -d)
hdiutil attach "$dmg" -nobrowse -readonly -mountpoint "$mount" >/dev/null
trap 'hdiutil detach "$mount" >/dev/null' EXIT
codesign --verify --deep --strict "$mount/Ghostnote.app"
if $signed; then spctl --assess --type execute --verbose "$mount/Ghostnote.app"; fi

mkdir -p web/public/download
cp "$dmg" web/public/download/Ghostnote.dmg
cp "$app.tar.gz" web/public/download/Ghostnote.app.tar.gz
url=$(node -e "process.stdout.write(new URL('Ghostnote.app.tar.gz', require('./src-tauri/tauri.conf.json').plugins.updater.endpoints[0]).href)")
cat > web/public/download/latest.json <<JSON
{
  "version": "$version",
  "pub_date": "$(date -u +%Y-%m-%dT%H:%M:%SZ)",
  "platforms": {
    "darwin-aarch64": { "signature": "$(cat "$app.tar.gz.sig")", "url": "$url" }
  }
}
JSON
cat > web/src/content/release.json <<JSON
{
  "version": "$version",
  "notarized": $signed,
  "sha256": "$(shasum -a 256 "$dmg" | cut -d' ' -f1)",
  "megabytes": $(stat -f %z "$dmg" | awk '{ printf "%.1f", $1 / 1e6 }'),
  "minimum": "$(defaults read "$PWD/$app/Contents/Info" LSMinimumSystemVersion)",
  "arch": "$(lipo -archs "$app/Contents/MacOS/ghostnote")"
}
JSON
cat web/src/content/release.json
