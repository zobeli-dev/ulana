#!/usr/bin/env bash
# Build the Rust runtime for Android: crates/ulana-jni as a shared library for
# phones (arm64-v8a, armeabi-v7a) and emulators (x86_64), into the React
# Native package, where its Expo module loads it to run views on the device.
#
#   scripts/build-android.sh            # release build
#   scripts/build-android.sh --debug    # faster to build, larger
#
# Needs the Android NDK (ANDROID_NDK_HOME, or one under ANDROID_HOME or
# ~/Library/Android/sdk) and cargo-ndk (`cargo install cargo-ndk`).
set -euo pipefail
cd "$(dirname "$0")/.."

flag=--release
if [[ "${1:-}" == "--debug" ]]; then
  flag=
fi

command -v cargo-ndk >/dev/null || {
  echo "cargo-ndk is missing: cargo install cargo-ndk" >&2
  exit 1
}

if [[ -z "${ANDROID_NDK_HOME:-}" ]]; then
  sdk="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-$HOME/Library/Android/sdk}}"
  ndk=$(ls -d "$sdk"/ndk/* 2>/dev/null | sort -V | tail -1 || true)
  [[ -n "$ndk" ]] || {
    echo "No Android NDK found. Install one with Android Studio (SDK Manager › SDK Tools › NDK) or set ANDROID_NDK_HOME." >&2
    exit 1
  }
  export ANDROID_NDK_HOME="$ndk"
fi

targets=(aarch64-linux-android armv7-linux-androideabi x86_64-linux-android)
installed=$(rustup target list --installed)
for t in "${targets[@]}"; do
  grep -qx "$t" <<<"$installed" || rustup target add "$t"
done

out=packages/react-native-local/android/src/main/jniLibs
rm -rf "$out"
# Luau is C++. Link its standard library statically so the .so needs nothing
# but the system's libraries; only C crosses the boundary, so it cannot clash
# with React Native's own libc++_shared.
export CXXSTDLIB=c++_static
# 24 is React Native's minimum.
cargo ndk --platform 24 -t arm64-v8a -t armeabi-v7a -t x86_64 -o "$out" build -p ulana-jni $flag
echo "wrote $out"
du -sh "$out"/*/libulana_jni.so
