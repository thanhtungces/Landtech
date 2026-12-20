#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
ANDROID_DIR="$ROOT_DIR/android"
BUILD_DIR="$ANDROID_DIR/build"
DIST_DIR="$ANDROID_DIR/dist"
SDK="/opt/android-sdk"
BT="$SDK/build-tools/35.0.0"
PLATFORM="$SDK/platforms/android-34/android.jar"
VERSION="2026.12.20"
APK_NAME="Tung_LandTech-${VERSION}.apk"
KEYSTORE="$HOME/.android/landtech-release.jks"

rm -rf "$BUILD_DIR"
mkdir -p "$BUILD_DIR/assets/www" "$BUILD_DIR/res/mipmap-xxhdpi" "$BUILD_DIR/res/mipmap-xxxhdpi" \
         "$BUILD_DIR/compiled" "$BUILD_DIR/gen" "$BUILD_DIR/classes" "$BUILD_DIR/dex" "$DIST_DIR"

# Copy web assets
cp "$ROOT_DIR/index.html" "$ROOT_DIR/manifest.webmanifest" "$BUILD_DIR/assets/www/"
cp -r "$ROOT_DIR/css" "$ROOT_DIR/js" "$ROOT_DIR/lib" "$ROOT_DIR/icons" "$ROOT_DIR/data" "$BUILD_DIR/assets/www/"

# Copy Android resources + icons
cp -r "$ANDROID_DIR/res/"* "$BUILD_DIR/res/"
cp "$ROOT_DIR/icons/icon-192.png" "$BUILD_DIR/res/mipmap-xxhdpi/ic_launcher.png"
cp "$ROOT_DIR/icons/icon-512.png" "$BUILD_DIR/res/mipmap-xxxhdpi/ic_launcher.png"

# 1. Compile resources
"$BT/aapt2" compile --dir "$BUILD_DIR/res" -o "$BUILD_DIR/compiled/res.zip"

# 2. Link resources + assets into base APK
"$BT/aapt2" link \
  -I "$PLATFORM" \
  --manifest "$ANDROID_DIR/AndroidManifest.xml" \
  -A "$BUILD_DIR/assets" \
  --java "$BUILD_DIR/gen" \
  -o "$BUILD_DIR/base.apk" \
  "$BUILD_DIR/compiled/res.zip"

# 3. Compile Java sources
javac -source 1.8 -target 1.8 -Xlint:-options \
  -cp "$PLATFORM" \
  -d "$BUILD_DIR/classes" \
  "$BUILD_DIR/gen/com/tunglandtech/app/R.java" \
  "$ANDROID_DIR/src/com/tunglandtech/app/MainActivity.java"

# 4. Convert .class to classes.dex
"$BT/d8" --min-api 24 --lib "$PLATFORM" --output "$BUILD_DIR/dex" $(find "$BUILD_DIR/classes" -name "*.class")

# 5. Add classes.dex to APK
cp "$BUILD_DIR/base.apk" "$BUILD_DIR/unsigned.apk"
(cd "$BUILD_DIR/dex" && zip -q -u "$BUILD_DIR/unsigned.apk" classes.dex)

# 6. Align APK
"$BT/zipalign" -f -p 4 "$BUILD_DIR/unsigned.apk" "$BUILD_DIR/aligned.apk"

# 7. Ensure signing keystore exists
if [ ! -f "$KEYSTORE" ]; then
  mkdir -p "$(dirname "$KEYSTORE")"
  keytool -genkeypair -v \
    -keystore "$KEYSTORE" \
    -storepass landtech2026 \
    -keypass landtech2026 \
    -alias landtech \
    -keyalg RSA -keysize 2048 -validity 10000 \
    -dname "CN=Tung_LandTech, OU=LandTech, O=NguyenThanhTung, L=DongNai, C=VN" >/dev/null 2>&1
fi

# 8. Sign APK
"$BT/apksigner" sign \
  --ks "$KEYSTORE" \
  --ks-pass pass:landtech2026 \
  --key-pass pass:landtech2026 \
  --ks-key-alias landtech \
  --out "$DIST_DIR/$APK_NAME" \
  "$BUILD_DIR/aligned.apk"

# 9. Verify signature
"$BT/apksigner" verify --verbose "$DIST_DIR/$APK_NAME" | head -n 10
ls -lh "$DIST_DIR/$APK_NAME"
