// Tests draw with react-native-web, and the Expo module is missing as it is
// on the web; tests pass a runtime (test/ffi.ts) where they need one.
import { mock } from "bun:test";

const web = await import("react-native-web");
mock.module("react-native", () => web);
mock.module("expo-modules-core", () => ({ requireOptionalNativeModule: () => null }));
