# Ulana in React Native and Expo

`@zobeli/ulana-react-native` draws Ulana views with React Native's own components on iOS, Android, and the web. Views run on a server (`ulana serve`, or your own built with the [Rust crate](rust.md)); the app follows them and draws each frame.

`@zobeli/ulana-react-native-local` runs views on the device instead: the same Rust runtime, sandbox, limits, and checks, in an Expo module for iOS and Android. See [Views on the device](#views-on-the-device).

## Install

```sh
npm install @zobeli/ulana-react-native     # or: bun add, yarn add, npx expo install
```

It ships TypeScript source, which Metro compiles. Its peer dependencies are `react` 19 and `react-native` 0.80 or later. It has no other dependencies.

In a monorepo, make sure there is one copy of React. Expo's Metro config finds Bun workspaces by itself; the Expo example in [`examples/expo`](../examples/expo) is set up that way.

## One view in one line

```tsx
import { UlanaServerView } from "@zobeli/ulana-react-native";

export function CounterScreen() {
  return (
    <ScrollView contentContainerStyle={{ padding: 16 }}>
      <UlanaServerView url="http://127.0.0.1:8790" name="counter" />
    </ScrollView>
  );
}
```

`UlanaServerView` follows the view, draws each frame, sends presses back, and shows the script's error above the last frame that worked. Pass `showErrors={false}` in production. It takes the same `theme`, `blocks`, `icons`, and `onHostAction` as `UlanaView`.

The Android emulator reaches your computer at `http://10.0.2.2:8790`. A phone on the same Wi-Fi needs the computer's address, with `ulana serve --bind 0.0.0.0:8790`.

## Hooks

For your own layout:

```tsx
import { UlanaView, useServerView, useServerViews } from "@zobeli/ulana-react-native";

function Views() {
  const { names } = useServerViews(URL);              // every view the server has, refreshed every 2 s
  const [name, setName] = useState("counter");
  const view = useServerView(URL, name);              // { frame, error, logs, offline, send, accept, snapshot }

  return (
    <>
      <Tabs names={names} value={name} onChange={setName} />
      {view.error ? <ErrorNote text={view.error} /> : null}
      {view.frame ? <UlanaView frame={view.frame} onEvent={view.send} /> : null}
    </>
  );
}
```

`useServerView` long-polls the server, so a saved script shows up at once. `send` posts a press and draws the answer. `accept(snapshot)` takes a snapshot you got elsewhere, such as the answer to writing a new script.

## Views on the device

`@zobeli/ulana-react-native-local` runs a view's script on the phone: no server, no network, and a tap redraws in well under a millisecond. It is the React Native counterpart of [`UlanaLocal`](swift.md#views-on-the-device) in Swift.

### Install

```sh
npm install @zobeli/ulana-react-native @zobeli/ulana-react-native-local
npx expo run:ios          # or run:android: a development build with the native module
```

It is an Expo module, so it needs a development build (`npx expo run:*`, or EAS Build), not Expo Go. In Expo Go and on the web the module is missing: `isLocalAvailable()` is false and the view shows a note saying so. A bare React Native app needs `npx install-expo-modules` once.

The npm package carries the runtime already built. From a clone of this repository, build it first (Rust with `rustup`, Xcode for iOS, and the Android NDK with `cargo install cargo-ndk` for Android):

```sh
scripts/build-xcframework.sh    # iOS: packages/react-native-local/ios/UlanaCore.xcframework
scripts/build-android.sh        # Android: packages/react-native-local/android/src/main/jniLibs
```

### One view

```tsx
import { UlanaLocalView } from "@zobeli/ulana-react-native-local";
import counter from "./views/counter.luau";

export function CounterScreen() {
  return (
    <UlanaLocalView
      source={counter}
      host={{ blocks: ["calendar"], actions: ["send"], images: ["https://images.example.com/"] }}
      data={{ name: "Ana" }}
      state={saved}                       // state saved earlier, or leave it out
      onState={(state) => save(state)}    // plain JSON: AsyncStorage, SecureStore, your server
    />
  );
}
```

- It loads and renders before the first paint, renders again after each press, and when `data` changes (compared as JSON).
- **A new `source` reloads the view and keeps its state.** This is how a model's new script goes in: keep the script in React state and set it. A script with an error keeps the last good frame, with the error above it (`showErrors={false}` in production).
- A new `host` starts the runtime again with the same state. `host` lists what the app accepts beyond the built-in blocks: `custom` block names, host action names, and image address prefixes. Without an image prefix, `image` blocks are refused.
- It takes the same `theme`, `blocks`, `icons`, and `onHostAction` as `UlanaView`.

### Saving a script changes the screen

To import `.luau` files, add the Metro helper:

```js
// metro.config.js
const { getDefaultConfig } = require("expo/metro-config");
const { withUlana } = require("@zobeli/ulana-react-native-local/metro");

module.exports = withUlana(getDefaultConfig(__dirname));
```

`import counter from "./counter.luau"` then gives the script's text, typed as a `string`. With Fast Refresh on, saving the file sends the new text to the running view, which reloads it in place and keeps its count. The script can also live in a TypeScript string; the same applies.

### The hook

```tsx
import { UlanaView } from "@zobeli/ulana-react-native";
import { useLocalSession } from "@zobeli/ulana-react-native-local";

const view = useLocalSession(source, { host, data, state, onState });
// { frame, error, logs, available, send, reset, state, session }
return view.frame ? <UlanaView frame={view.frame} onEvent={view.send} /> : null;
```

`reset(source?)` forgets the state. `state()` reads it now. `logs` holds the last 50 lines the script printed.

### Lower level

`LocalSession` is what the hook drives: `open()`, `close()` (frees the runtime and keeps the state), `setSource`, `setData`, `setHost`, `send`, `reset`, and `subscribe`/`getSnapshot` for `useSyncExternalStore`. `LocalView` is one view in the runtime, with no React. Use it to check a model's script before showing it:

```ts
import type { Json } from "@zobeli/ulana-react-native";
import { LocalView, UlanaError, type HostSpec } from "@zobeli/ulana-react-native-local";

function check(source: string, data: Json, host: HostSpec): string | null {
  let view: LocalView | null = null;
  try {
    view = LocalView.create(source, { host });
    view.render(data);
    return null;
  } catch (e) {
    return e instanceof UlanaError ? e.message : String(e);   // hand this back to the model
  } finally {
    view?.release();
  }
}
```

Each call runs on the JavaScript thread, capped at 100 ms and 16 MB. A typical one takes well under a millisecond. A `LocalView` is freed by `release()` or when the app's JavaScript reloads. A `UlanaError` has a `kind` (`syntax`, `runtime`, `memory`, `timeout`, `invalid`, `stale`, `unknown_event`, `argument`, `unavailable`) and a `message` written to be read by a person or a model.

## Drawing a frame yourself

```tsx
<UlanaView
  frame={frame}                                    // { version, root }, checked by the runtime
  theme={theme}
  onEvent={(version, id, value) => runOnServer(version, id, value).then(setFrame)}
  onHostAction={(name, value) => name === "send" && sendMessage(String(value))}
  blocks={{ calendar: CalendarBlock }}             // your own blocks, by the name a view gives ui.custom
  icons={myIcons}                                  // see below
/>
```

- `onEvent` is a press or change on the view's own handlers. Run it where the view runs, render again, and pass the new frame.
- `onHostAction` is a press on an action your app named (`ui.host("send", …)`). Your app decides what happens.
- A custom block gets `{ props, theme }`. A name you did not register shows a short note, and a block that throws is caught by an error boundary, so one broken block never takes the screen down.
- `isFrame(value)` is a light check for a response you are about to draw. The runtime has already checked the tree.

## Theme

A view only names tokens. The theme decides how they look:

```tsx
import { makeTheme } from "@zobeli/ulana-react-native";

const theme = makeTheme({
  colors: { canvas: "#F1F2F4", ink: "#14171C" },
  tones: { accent: { fg: "#C2410C", soft: "#FFEDD5" } },
  fonts: { regular: "IBMPlexSans-Regular", medium: "IBMPlexSans-Medium", semibold: "IBMPlexSans-SemiBold", mono: "IBMPlexMono-Regular" },
  radius: { card: 18 },
});
```

`makeTheme` merges each group one level deep into `defaultTheme`: `colors`, `tones` (`fg` and a `soft` background for each of `default`, `muted`, `accent`, `success`, `warning`, `danger`), `space` (`none` to `xl`, in points), `radius`, `text` (size, line height, and weight per style, `display` to `mono`), `fonts`, and `hitSize` (44 by default).

## Icons

Views name icons from a fixed set (`ICON_NAMES`: `add`, `check`, `star`, `sun`, `calendar`, …). By default the package draws them as text glyphs, so it needs no icon font. Pass your own set for better ones. With Expo:

```tsx
import Ionicons from "@expo/vector-icons/Ionicons";
import type { IconName, IconRenderer } from "@zobeli/ulana-react-native";

const NAMES: Record<IconName, React.ComponentProps<typeof Ionicons>["name"]> = { add: "add", star: "star", /* … */ };
const icons: IconRenderer = ({ name, size, color }) => <Ionicons name={NAMES[name]} size={size} color={color} />;
```

[`examples/expo/src/icons.tsx`](../examples/expo/src/icons.tsx) maps every name.

## Accessibility

Headings use the header role. Buttons, items with actions, switches, choices (a radio group), fields, and progress bars use their native roles. Icons with a `label` are announced, and icons without one are hidden. Images require `alt`. Pressable things are at least 44 points tall.

## Tests

```sh
cd packages/react-native && bun run typecheck && bun test
cd packages/react-native-local && bun run typecheck && bun test
```

`test/render.test.tsx` draws every block through react-native-web with no device. `test/sync.test.ts` fails when the TypeScript types drift from the Rust schema. The local package's `test/session.test.ts` runs `LocalSession` against the real Rust runtime: `test/ffi.ts` builds `crates/ulana-jni` with cargo and calls its C functions through `bun:ffi`, as the Swift and Kotlin modules do.
