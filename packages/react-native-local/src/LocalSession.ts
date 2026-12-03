// A view on the device kept up to date for React: the counterpart of
// `LocalSession` in Swift (packages/swift-local).

import type { Frame, Json } from "@zobeli/ulana-react-native";

import { LocalView, UNAVAILABLE, UlanaError, nativeRuntime, type HostSpec, type NativeRuntime, type State } from "./LocalView";

/** What a session shows. A new object whenever something changes. */
export type LocalSnapshot = {
  /** The last frame that rendered; it stays while the script has an error. */
  frame: Frame | null;
  /** The script's error, written to be read by a person or a model. */
  error: string | null;
  /** What the script printed, the last 50 lines. */
  logs: string[];
};

export type LocalSessionOptions = {
  host?: HostSpec;
  /** What the view's function gets. */
  data?: Json;
  /** State saved earlier. */
  state?: State;
  /** Called with the state after it may have changed, to save it. */
  onState?: (state: State) => void;
};

const EMPTY: LocalSnapshot = { frame: null, error: null, logs: [] };
const MAX_LOGS = 50;

/**
 * One view running on the device. It renders when it opens, after every
 * event, and when the script, the data, or the host changes. A script with
 * an error keeps its last good frame and reports the error, like a server
 * does. `useLocalSession` and `UlanaLocalView` drive it for you.
 *
 * Nothing runs until `open()`, and `close()` frees the runtime and keeps the
 * state, so it can open again later.
 */
export class LocalSession {
  /** Called with the state after it may have changed, to save it. */
  onState: ((state: State) => void) | undefined;

  private view: LocalView | null = null;
  private opened = false;
  private source: string;
  /** The source the view runs, which differs from `source` while a new one fails. */
  private loaded: string | null = null;
  private host: HostSpec;
  private hostKey: string;
  private data: Json;
  private dataKey: string;
  private saved: State;
  private current: LocalSnapshot;
  private readonly listeners = new Set<() => void>();
  private readonly runtime: NativeRuntime | null;

  constructor(source: string, options: LocalSessionOptions = {}, runtime: NativeRuntime | null = nativeRuntime()) {
    this.runtime = runtime;
    this.source = source;
    this.host = options.host ?? {};
    this.hostKey = JSON.stringify(this.host);
    this.data = options.data ?? null;
    this.dataKey = JSON.stringify(this.data);
    this.saved = options.state ?? {};
    this.onState = options.onState;
    this.current = runtime ? EMPTY : { ...EMPTY, error: UNAVAILABLE };
  }

  /** Whether views can run on this device. */
  get available(): boolean {
    return this.runtime !== null;
  }

  // For useSyncExternalStore: stable functions.
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): LocalSnapshot => this.current;

  /** Load the script and render. Does nothing if it is open already. */
  open(): void {
    this.opened = true;
    if (this.view || !this.runtime) return;
    try {
      this.view = LocalView.create(this.source, { host: this.host, state: this.saved }, this.runtime);
      this.loaded = this.source;
    } catch (e) {
      this.fail(e);
      return;
    }
    this.render();
  }

  /** Free the runtime and keep the state and the last frame. `open()` starts it again. */
  close(): void {
    this.opened = false;
    const view = this.view;
    if (!view) return;
    this.view = null;
    this.loaded = null;
    try {
      this.saved = view.state();
    } catch {
      // Keep the state saved after the last render.
    }
    view.release();
  }

  /** Swap in a new script and keep the state. On an error the last good frame stays. */
  setSource(source: string): void {
    this.source = source;
    if (!this.opened) return;
    if (!this.view) {
      // The last script did not load; this one may.
      this.open();
      return;
    }
    if (this.loaded === source) {
      // Back to the script that runs, after one that failed: clear its error.
      if (this.current.error) this.render();
      return;
    }
    try {
      this.view.reload(source);
      this.loaded = source;
    } catch (e) {
      this.fail(e);
      return;
    }
    this.render();
  }

  /** Render again with new data. Data equal to the last (as JSON) does nothing. */
  setData(data: Json): void {
    const key = JSON.stringify(data ?? null);
    if (key === this.dataKey) return;
    this.data = data ?? null;
    this.dataKey = key;
    this.render();
  }

  /** Accept other blocks, actions, or images. Starts the runtime again with the same state. */
  setHost(host: HostSpec): void {
    const key = JSON.stringify(host);
    if (key === this.hostKey) return;
    this.host = host;
    this.hostKey = key;
    if (!this.opened) return;
    this.close();
    this.open();
  }

  /** Pass to `UlanaView`'s `onEvent`: run the handler, then render again. */
  send = (version: number, id: string, value: Json): void => {
    const view = this.view;
    if (!view) return;
    try {
      view.event(version, id, value);
    } catch (e) {
      // The screen had an old frame; the latest is already showing.
      if (e instanceof UlanaError && e.kind === "stale") return;
      this.fail(e);
      return;
    }
    this.render();
  };

  /** Forget the state and start the script again, or a new one. */
  reset(source: string = this.source): void {
    const wasOpen = this.opened;
    this.close();
    this.saved = {};
    this.source = source;
    this.emit(this.runtime ? EMPTY : this.current);
    if (wasOpen) this.open();
  }

  /** The view's state, to save. */
  state(): State {
    if (this.view) {
      try {
        return this.view.state();
      } catch {
        // Fall back to the last saved state.
      }
    }
    return this.saved;
  }

  private render(): void {
    const view = this.view;
    if (!view) return;
    let frame: Frame | null = null;
    let error: string | null = null;
    try {
      frame = view.render(this.data);
    } catch (e) {
      error = text(e);
    }
    const logs = this.withLogs(view);
    try {
      this.saved = view.state();
      this.onState?.(this.saved);
    } catch {
      // A state the runtime cannot give back is reported by the next call.
    }
    this.emit({ frame: frame ?? this.current.frame, error, logs });
  }

  private fail(e: unknown): void {
    const logs = this.view ? this.withLogs(this.view) : this.current.logs;
    this.emit({ frame: this.current.frame, error: text(e), logs });
  }

  private withLogs(view: LocalView): string[] {
    let lines: string[] = [];
    try {
      lines = view.takeLogs();
    } catch {
      return this.current.logs;
    }
    return lines.length ? [...this.current.logs, ...lines].slice(-MAX_LOGS) : this.current.logs;
  }

  private emit(next: LocalSnapshot): void {
    this.current = next;
    for (const listener of [...this.listeners]) listener();
  }
}

function text(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

