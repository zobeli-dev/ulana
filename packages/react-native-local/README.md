# @zobeli/ulana-react-native-local

Run [Ulana](https://github.com/zobeli-dev/ulana) views on the device in React Native, on iOS and Android: the Rust runtime with Luau, the same sandbox, limits, and checks as on a server, in an Expo module. It draws with [`@zobeli/ulana-react-native`](https://www.npmjs.com/package/@zobeli/ulana-react-native).

```tsx
import { UlanaLocalView } from "@zobeli/ulana-react-native-local";
import counter from "./views/counter.luau";

<UlanaLocalView source={counter} onState={save} />;
```

- `UlanaLocalView` and `useLocalSession` run a view, render after each press, and reload a new `source` while keeping its state.
- `withUlana` (from `@zobeli/ulana-react-native-local/metro`) lets the app import `.luau` files, so saving one changes the screen with Fast Refresh.
- `LocalView` is the lower level, for checking a model's script before showing it.

It needs a development build (`npx expo run:ios`, `npx expo run:android`), not Expo Go; on the web and in Expo Go, `isLocalAvailable()` is false. From a clone, build the runtime first with `scripts/build-xcframework.sh` and `scripts/build-android.sh`.

Guide: [docs/react-native.md](https://github.com/zobeli-dev/ulana/blob/main/docs/react-native.md#views-on-the-device). MIT licensed.
