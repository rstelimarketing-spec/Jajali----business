#!/usr/bin/env bash
set -euo pipefail

APP_MAIN="android/app/src/main"
JAVA_DIR="$APP_MAIN/java/com/jajali/business"

mkdir -p "$JAVA_DIR"
cp android-native/AndroidManifest.xml "$APP_MAIN/AndroidManifest.xml"
cp android-native/MainActivity.java "$JAVA_DIR/MainActivity.java"
cp android-native/NativeBridge.java "$JAVA_DIR/NativeBridge.java"
cp android-native/CallerIdService.java "$JAVA_DIR/CallerIdService.java"
cp android-native/CallerOverlay.java "$JAVA_DIR/CallerOverlay.java"

echo "Synced JAJALI Business Android native files into $APP_MAIN"
