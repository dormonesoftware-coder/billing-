#!/bin/sh
# Builds public/billing-printer.apk with the Android SDK tools only (no Gradle). Run from the project folder: sh printer-app/build.sh
# Raise android:versionCode in the manifest for every new version. Signed with this computer's Android key:
# an update must be signed with the same key, or the old app has to be removed first.
set -e
SDK="${ANDROID_HOME:-$LOCALAPPDATA/Android/Sdk}"; BT="$SDK/build-tools/36.0.0"; JAR="$SDK/platforms/android-35/android.jar"
O=$(mktemp -d); trap 'rm -rf "$O"' EXIT; W=$(cygpath -m "$O" 2>/dev/null || echo "$O")
mkdir "$O/test" "$O/classes" "$O/dex"
javac -d "$W/test" printer-app/src/shop/billing/printer/Job.java printer-app/test/shop/billing/printer/JobTest.java && java -cp "$W/test" shop.billing.printer.JobTest
javac -encoding UTF-8 --release 11 -cp "$JAR" -d "$W/classes" printer-app/src/shop/billing/printer/*.java
"$BT/aapt2" compile --dir printer-app/res -o "$W/res.zip"
"$BT/aapt2" link -o "$W/a.apk" -I "$JAR" --manifest printer-app/AndroidManifest.xml "$W/res.zip"
java -cp "$BT/lib/d8.jar" com.android.tools.r8.D8 --release --min-api 24 --lib "$JAR" --output "$W/dex" $(find "$W/classes" -name '*.class')
(cd "$O/dex" && jar uf "$W/a.apk" classes.dex 2>/dev/null) || jar --update --file "$W/a.apk" -C "$W/dex" classes.dex
"$BT/zipalign" -f 4 "$W/a.apk" "$W/b.apk"
java -jar "$BT/lib/apksigner.jar" sign --ks "$HOME/.android/debug.keystore" --ks-pass pass:android --out public/billing-printer.apk --v4-signing-enabled false "$W/b.apk"
java -jar "$BT/lib/apksigner.jar" verify --print-certs public/billing-printer.apk | head -1
"$BT/aapt2" dump badging public/billing-printer.apk | grep -E "^package|launchable|targetSdk"
