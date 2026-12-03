# Ulana

Luau scripts that draw native UI. Read [README.md](README.md) for what it is, [spec/ulana.md](spec/ulana.md) for the API a view sees, and [docs/](docs) for the guide to each platform (Swift, React Native, Rust, models, protocol). Keep the docs in step with the code in the same change.

## Layout

| Path | What it is |
| --- | --- |
| `crates/ulana/src/block.rs` | The blocks, actions, and tokens. The source of truth for the tree. |
| `crates/ulana/src/check.rs` | `Host`, `Limits`, `parse`, and the checker every tree passes. |
| `crates/ulana/src/runtime.rs` | `View`: the sandbox, the clock, state, events, reload. |
| `crates/ulana/src/prelude.luau` | The `ui` library, loaded before the sandbox turns on. |
| `crates/ulana/src/convert.rs` | Luau values to JSON and back, with the checks a script cannot skip. |
| `crates/ulana/tests/sandbox.rs` | Tests that try to get out of the sandbox. |
| `crates/ulana-cli/src/main.rs` | The `ulana` binary: `render`, `check`, `serve`, `schema`. |
| `crates/ulana-cli/src/serve.rs` | `ulana serve`: one thread owns every view, rescans the folder every 250 ms, and answers long polls when a view's revision moves. |
| `packages/react-native` | The renderer. `src/types.ts` mirrors `block.rs` by hand; `test/sync.test.ts` fails when they drift. `src/server.tsx` has `useServerView`, `useServerViews`, and `UlanaServerView`, which speak the `ulana serve` protocol. |
| `crates/ulana-ffi` | The C interface (`include/ulana.h`): JSON in, `{"ok"}` or `{"error"}` out, panics caught. `scripts/build-xcframework.sh` builds it for iPhone, the simulator, and macOS into `packages/swift-local/UlanaCore.xcframework` and `packages/react-native-local/ios` (not committed). |
| `crates/ulana-jni` | JNI functions over the C interface, for Android (`dev.zobeli.ulana.local.UlanaNative`). `scripts/build-android.sh` builds it with cargo-ndk into `packages/react-native-local/android/src/main/jniLibs` (not committed). Its cdylib also exports the C functions, which the local package's tests load with `bun:ffi`. |
| `packages/react-native-local` | `@zobeli/ulana-react-native-local`, an Expo module (`ios/UlanaLocalModule.swift`, `android/…/UlanaLocalModule.kt`) that runs views on the device. Both modules pass the runtime's JSON envelopes through to `src/LocalView.ts`; `src/LocalSession.ts` mirrors Swift's `LocalSession`; `metro.js` lets an app import `.luau` files. |
| `Package.swift`, `packages/swift` | The `Ulana` Swift package, at the repository root so SwiftPM can add it by URL. `Frame.swift` mirrors `block.rs` by hand, `UlanaView.swift` draws with SwiftUI, `Session.swift` has `ServerSession`, `UlanaSessionView.swift` draws any session. `Tests/UlanaTests/SchemaTests.swift` fails when the Swift types drift from the schema. |
| `packages/swift-local` | The `UlanaLocal` Swift package: `LocalView` over the C interface and `LocalSession`. It depends on the root package by path and on `UlanaCore.xcframework` (built, not committed). It is a separate package so `Ulana` never depends on a file that may be missing. |
| `examples/ios` | SwiftUI example app, generated with XcodeGen from `project.yml` (the `.xcodeproj` is not committed). |
| `packages/react-native/test/render.test.tsx` | Draws every block through react-native-web (`test/setup.ts` swaps the module), no device needed. |
| `examples/views` | Views `ulana serve examples/views` runs. |
| `examples/expo` | The example app. A Bun workspace with `packages/*`, so there is one copy of React; install from the root. |
| `examples/expo/src/ai.ts` | Asks the OpenRouter model for a new script (`changeView`): the prompt, the answer split into a sentence and a script, and the repair loop. `test/change.test.ts` covers it with a fake `fetch`; `test/e2e.live.ts` is a real run, not part of `bun test`. |
| `examples/expo/src/Chat.tsx` | The chat panel: connect a key (`keyStore.ts`), ask, undo. |
| `examples/expo/src/device.ts` | The views the example runs on the device in a development build (the Device switch), imported from `examples/views`. |
| `spec/frame.schema.json` | Generated. `ULANA_BLESS=1 cargo test -p ulana --test schema` rewrites it. |

## Rules

- A view is untrusted code. Never give it a way to reach the network, files, the host's tools, or another view. A new capability goes through a host action the host names, not a new global.
- Every tree is checked in Rust before it is drawn, wherever it came from. Do not move a check into a renderer.
- Changing a block means changing `block.rs`, the checker if it has rules, `prelude.luau` if the Luau call changes, `spec/ulana.md`, `types.ts`, `UlanaView.tsx`, the sync test's field list, `Frame.swift` and the Swift `UlanaView.swift`, and the schema (bless it).
- Errors are read by models. Name the path and say what would be accepted.

## Check

```sh
cargo fmt --all --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
swift test
scripts/build-xcframework.sh && (cd packages/swift-local && swift test)
scripts/build-android.sh
(cd examples/ios && xcodegen && xcodebuild -project UlanaExample.xcodeproj -scheme UlanaExample -destination 'generic/platform=iOS Simulator' CODE_SIGNING_ALLOWED=NO build)
bun install
(cd packages/react-native && bun run typecheck && bun test)
(cd packages/react-native-local && bun run typecheck && bun test)
(cd examples/expo && bun run typecheck && bun test && CI=1 bunx expo export --platform ios --platform web --output-dir /tmp/ulana-export)
```

Commits are conventional commits (`feat:`, `fix:`, `docs:`, `chore:`). One branch, one change.
