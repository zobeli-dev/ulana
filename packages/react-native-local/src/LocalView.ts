// One view running on this device, over the Expo module `UlanaLocal`: the
// Rust runtime with Luau in its sandbox (no network or files, read-only
// libraries, 16 MB and 100 ms per call), and the same checks as on a server.

import { requireOptionalNativeModule } from "expo-modules-core";
import type { Frame, Json } from "@zobeli/ulana-react-native";

/** What a view keeps between renders. Save it to keep a count or a list. */
export type State = { [key: string]: Json };

/** What the app accepts beyond the built-in blocks. */
export type HostSpec = {
  /** Names a view may give `ui.custom`, such as `calendar`. */
  blocks?: string[];
  /** Names a view may give `ui.host`, such as `send`. */
  actions?: string[];
  /** Image addresses must start with one of these, such as `https://images.example.com/`. */
  images?: string[];
};

/**
 * The calls the native module answers. Each takes and gives JSON text; every
 * answer is `{"ok": …}` or `{"error": {"kind", "message"}}`. You only need
 * this type to pass your own runtime, such as a fake in a test.
 */
export type NativeRuntime = {
  create(source: string, host: string, state: string | null): string;
  render(view: number, data: string | null): string;
  event(view: number, version: number, id: string, value: string | null): string;
  reload(view: number, source: string): string;
  state(view: number): string;
  takeLogs(view: number): string;
  release(view: number): void;
};

/** Why the runtime refused a call. `message` is written to be read by a person or a model. */
export class UlanaError extends Error {
  /**
   * `syntax`, `runtime`, `memory`, `timeout`, `invalid`, `stale`,
   * `unknown_event`, `argument`, `panic`, or `unavailable`.
   */
  readonly kind: string;
  constructor(kind: string, message: string) {
    super(message);
    this.name = "UlanaError";
    this.kind = kind;
  }
}

export const UNAVAILABLE =
  "The Ulana runtime is not in this build of the app. Views on the device need a development build " +
  "(npx expo run:ios or npx expo run:android), not Expo Go or the web.";

let found: NativeRuntime | null | undefined;

/** The native module, or `null` in Expo Go, on the web, or before a native rebuild. */
export function nativeRuntime(): NativeRuntime | null {
  if (found === undefined) found = requireOptionalNativeModule<NativeRuntime>("UlanaLocal");
  return found;
}

/** Whether views can run on this device. False in Expo Go and on the web. */
export function isLocalAvailable(): boolean {
  return nativeRuntime() !== null;
}

function unwrap<T>(text: string): T {
  let envelope: { ok?: T; error?: { kind: string; message: string } };
  try {
    envelope = JSON.parse(text) as typeof envelope;
  } catch {
    throw new UlanaError("internal", `the runtime answered with text that is not JSON: ${text.slice(0, 200)}`);
  }
  if (envelope.error) throw new UlanaError(envelope.error.kind, envelope.error.message);
  return envelope.ok as T;
}

/**
 * One view on the device. The lower level under `LocalSession` and
 * `useLocalSession`: use it to check a script before showing it, or to run a
 * view without React. Call `release` when done; it is not freed otherwise
 * until the app's JavaScript reloads.
 *
 * ```ts
 * const view = LocalView.create(source, { host: { blocks: ["calendar"] } });
 * const frame = view.render({ name: "Ana" });
 * view.event(frame.version, "h1");
 * view.release();
 * ```
 */
export class LocalView {
  private handle: number | null;

  private constructor(
    private readonly runtime: NativeRuntime,
    handle: number,
  ) {
    this.handle = handle;
  }

  /** Load a script, with state saved earlier if there is any. Throws a `UlanaError`. */
  static create(
    source: string,
    options: { host?: HostSpec; state?: State } = {},
    runtime: NativeRuntime | null = nativeRuntime(),
  ): LocalView {
    if (!runtime) throw new UlanaError("unavailable", UNAVAILABLE);
    const handle = unwrap<number>(
      runtime.create(source, JSON.stringify(options.host ?? {}), options.state ? JSON.stringify(options.state) : null),
    );
    return new LocalView(runtime, handle);
  }

  /** Run the view with `data` and check the tree it returns. */
  render(data: Json = null): Frame {
    return unwrap<Frame>(this.runtime.render(this.live(), JSON.stringify(data)));
  }

  /** Run the handler an `event` action named in frame `version`. Render again afterwards to see the change. */
  event(version: number, id: string, value: Json = null): void {
    unwrap<null>(this.runtime.event(this.live(), version, id, JSON.stringify(value)));
  }

  /** Swap in a new script and keep the state. On an error the old script stays. */
  reload(source: string): void {
    unwrap<null>(this.runtime.reload(this.live(), source));
  }

  /** The view's state, to save and pass back to `create` later. */
  state(): State {
    return unwrap<State>(this.runtime.state(this.live()));
  }

  /** What the script printed since the last call. */
  takeLogs(): string[] {
    return unwrap<string[]>(this.runtime.takeLogs(this.live()));
  }

  /** Free the view. Later calls throw. */
  release(): void {
    if (this.handle === null) return;
    this.runtime.release(this.handle);
    this.handle = null;
  }

  get released(): boolean {
    return this.handle === null;
  }

  private live(): number {
    if (this.handle === null) throw new UlanaError("argument", "this view was released; create it again");
    return this.handle;
  }
}
