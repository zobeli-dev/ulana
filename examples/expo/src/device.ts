// Views bundled into the app and run on the device by the Rust runtime, with
// no server. They are the same files `ulana serve` runs: with Fast Refresh,
// saving one changes the screen at once and keeps its state (metro.config.js
// lets the app import .luau files).

import type { Json } from "@zobeli/ulana-react-native";
import type { HostSpec, State } from "@zobeli/ulana-react-native-local";

import agenda from "../../views/agenda.luau";
import agendaData from "../../views/agenda.json";
import counter from "../../views/counter.luau";
import todo from "../../views/todo.luau";
import weather from "../../views/weather.luau";

/** What this app accepts beyond the built-in blocks, as `ulana serve` is started in the README. */
export const HOST: HostSpec = { blocks: ["calendar"], actions: ["send"], images: ["https://picsum.photos/"] };

export const DEVICE_VIEWS: { name: string; source: string; data?: Json }[] = [
  { name: "agenda", source: agenda, data: agendaData as Json },
  { name: "counter", source: counter },
  { name: "todo", source: todo },
  { name: "weather", source: weather },
];

/** Each view's state, so it survives switching tabs. An app would save it to storage. */
export const saved = new Map<string, State>();
