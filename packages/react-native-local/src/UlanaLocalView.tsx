import { useLayoutEffect, useMemo, useState, useSyncExternalStore } from "react";
import type { ComponentType } from "react";
import { Text, View } from "react-native";
import { UlanaView, defaultTheme } from "@zobeli/ulana-react-native";
import type { CustomBlockProps, IconRenderer, Json, Theme } from "@zobeli/ulana-react-native";

import { LocalSession, type LocalSnapshot } from "./LocalSession";
import type { HostSpec, State } from "./LocalView";

export type UseLocalSessionOptions = {
  /** What the app accepts beyond the built-in blocks. A change starts the runtime again with the same state. */
  host?: HostSpec | undefined;
  /** What the view's function gets. A change (compared as JSON) renders again. */
  data?: Json | undefined;
  /** State saved earlier. Read once, when the view first opens. */
  state?: State | undefined;
  /** Called with the state after it may have changed, to save it. */
  onState?: ((state: State) => void) | undefined;
};

export type LocalSessionView = LocalSnapshot & {
  /** False in Expo Go and on the web, where the native module is missing. `error` says so. */
  available: boolean;
  /** Pass to `UlanaView`'s `onEvent`. */
  send: (version: number, id: string, value: Json) => void;
  /** Forget the state and start the script again, or a new one. */
  reset: (source?: string) => void;
  /** The view's state now, to save. */
  state: () => State;
  /** The session itself, for anything else. */
  session: LocalSession;
};

/**
 * Run a view on the device. When `source` changes the view reloads and keeps
 * its state, so a new script from a model, or a `.luau` file you save while
 * Fast Refresh runs, shows up at once. A script with an error keeps its last
 * good frame and sets `error`.
 *
 * ```tsx
 * const view = useLocalSession(source, { data: { name: "Ana" } });
 * return view.frame ? <UlanaView frame={view.frame} onEvent={view.send} /> : null;
 * ```
 */
export function useLocalSession(source: string, options: UseLocalSessionOptions = {}): LocalSessionView {
  const { host, data, state, onState } = options;
  const [session] = useState(() => new LocalSession(source, { host: host ?? {}, data: data ?? null, state: state ?? {} }));
  const snapshot = useSyncExternalStore(session.subscribe, session.getSnapshot, session.getSnapshot);
  const hostKey = JSON.stringify(host ?? {});
  const dataKey = JSON.stringify(data ?? null);

  // Layout effects, so the first frame is drawn before the screen shows.
  useLayoutEffect(() => {
    session.onState = onState;
  });
  useLayoutEffect(() => {
    session.open();
    return () => session.close();
  }, [session]);
  useLayoutEffect(() => {
    session.setHost(JSON.parse(hostKey) as HostSpec);
  }, [session, hostKey]);
  useLayoutEffect(() => {
    session.setSource(source);
  }, [session, source]);
  useLayoutEffect(() => {
    session.setData(JSON.parse(dataKey) as Json);
  }, [session, dataKey]);

  return useMemo(
    () => ({
      ...snapshot,
      available: session.available,
      send: session.send,
      reset: (next?: string) => session.reset(next),
      state: () => session.state(),
      session,
    }),
    [snapshot, session],
  );
}

export type UlanaLocalViewProps = UseLocalSessionOptions & {
  /** The view's Luau script. Changing it reloads the view and keeps its state. */
  source: string;
  theme?: Theme;
  onHostAction?: (name: string, value: Json) => void;
  blocks?: Record<string, ComponentType<CustomBlockProps>>;
  icons?: IconRenderer;
  /** Show the script's error above the view. Turn it off in production. Default true. */
  showErrors?: boolean;
};

/**
 * One view running on the device, with its error shown above the last frame
 * that worked.
 *
 * ```tsx
 * import counter from "./views/counter.luau";
 *
 * <UlanaLocalView source={counter} host={{ blocks: ["calendar"] }} onState={save} />
 * ```
 */
export function UlanaLocalView({
  source,
  host,
  data,
  state,
  onState,
  theme = defaultTheme,
  showErrors = true,
  ...rest
}: UlanaLocalViewProps) {
  const view = useLocalSession(source, { host, data, state, onState });
  const note = (text: string, tone: "danger" | "muted") => (
    <View style={{ backgroundColor: theme.tones[tone].soft, borderRadius: theme.radius.control, padding: theme.space.sm }}>
      <Text style={{ color: theme.tones[tone].fg, fontSize: theme.text.caption.fontSize, fontFamily: theme.fonts.mono }}>{text}</Text>
    </View>
  );
  return (
    <View style={{ gap: theme.space.md }}>
      {view.error && (showErrors || !view.available) ? note(view.error, view.available ? "danger" : "muted") : null}
      {view.frame ? <UlanaView frame={view.frame} theme={theme} onEvent={view.send} {...rest} /> : null}
    </View>
  );
}
