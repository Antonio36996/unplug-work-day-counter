#!/bin/bash
# Unplug, by Antonio36996. SPDX-License-Identifier: AGPL-3.0-only. Additional terms: NOTICE.md
# Builds and signs the APK without Gradle, with the Debian tools and Google's android.jar and r8.jar.
# Handy on ARM machines, for which Google ships no build tools. Everywhere else: gradle assembleRelease
set -euo pipefail
cd "$(dirname "$0")"
T="${ANDROID_BUILD:-$HOME/.cache/android-build}"; JAR="$T/platform/android.jar"; M=app/src/main; B=build/manual
KEY="${UNPLUG_KEYSTORE:-$HOME/.config/unplug/release.jks}" # never inside the repository
value() { sed -nE "s/^ *$1 '?([^']*)'?$/\1/p" app/build.gradle; }
rm -rf "$B"; mkdir -p "$B/gen" "$B/classes" "$B/dex" "$B/assets"
cp -r ../public/. "$B/assets"; rm -r "$B/assets/screenshots" "$B/assets/sw.js"
sed "s/<manifest /<manifest package=\"$(value applicationId)\" /" "$M/AndroidManifest.xml" > "$B/AndroidManifest.xml"
LD_LIBRARY_PATH="${T}/lib" aapt package -f -m -J "$B/gen" -M "$B/AndroidManifest.xml" -S "$M/res" -A "$B/assets" -I "$JAR" \
  --min-sdk-version "$(value minSdk)" --target-sdk-version "$(value targetSdk)" \
  --version-code "$(value versionCode)" --version-name "$(value versionName)" -F "$B/app.apk"
javac -nowarn --release 11 -encoding UTF-8 -cp "$JAR" -d "$B/classes" $(find "$M/java" "$B/gen" -name '*.java')
java -cp "$T/r8.jar" com.android.tools.r8.D8 --release --min-api "$(value minSdk)" --lib "$JAR" --output "$B/dex" $(find "$B/classes" -name '*.class')
(cd "$B/dex" && zip -q ../app.apk classes.dex)
LD_LIBRARY_PATH="${T}/lib" zipalign -f 4 "$B/app.apk" "$B/aligned.apk"
if [ ! -f "$KEY" ]; then
  mkdir -p "$(dirname "$KEY")"; (umask 077; openssl rand -hex 24 > "$KEY.pass")
  keytool -genkeypair -keystore "$KEY" -storepass:file "$KEY.pass" -alias unplug -keyalg RSA -keysize 4096 -validity 20000 -dname "CN=Unplug" 2>/dev/null
  chmod 600 "$KEY"; echo "New signing key in $KEY. Keep a copy: without it nobody can update the app."
fi
OUT="build/unplug-$(value versionName).apk"
apksigner sign --ks "$KEY" --ks-pass "file:$KEY.pass" --min-sdk-version "$(value minSdk)" --out "$OUT" "$B/aligned.apk"
apksigner verify --min-sdk-version "$(value minSdk)" "$OUT" && ls -la "$OUT"
