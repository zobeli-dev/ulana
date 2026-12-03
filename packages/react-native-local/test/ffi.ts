// The real Rust runtime for tests, through bun:ffi: a `NativeRuntime` that does
// what the Swift and Kotlin modules do, over the C functions that
// `libulana_jni` exports (crates/ulana-ffi). Built with cargo on first use.

import { CString, dlopen, FFIType, type Pointer } from "bun:ffi";
import { join } from "node:path";

import type { NativeRuntime } from "../src";

const root = join(import.meta.dir, "../../..");

function build(): string {
  const r = Bun.spawnSync(["cargo", "build", "-p", "ulana-jni", "--quiet"], { cwd: root, stderr: "pipe" });
  if (r.exitCode !== 0) throw new Error(`cargo build -p ulana-jni failed:\n${r.stderr.toString()}`);
  const ext = process.platform === "darwin" ? "dylib" : process.platform === "win32" ? "dll" : "so";
  return join(root, "target/debug", `${process.platform === "win32" ? "" : "lib"}ulana_jni.${ext}`);
}

const { ptr, u64, void: none } = FFIType;
const lib = dlopen(build(), {
  ulana_view_new: { args: [ptr, ptr, ptr, ptr], returns: ptr },
  ulana_view_render: { args: [ptr, ptr], returns: ptr },
  ulana_view_event: { args: [ptr, u64, ptr, ptr], returns: ptr },
  ulana_view_reload: { args: [ptr, ptr], returns: ptr },
  ulana_view_state: { args: [ptr], returns: ptr },
  ulana_view_take_logs: { args: [ptr], returns: ptr },
  ulana_view_free: { args: [ptr], returns: none },
  ulana_string_free: { args: [ptr], returns: none },
});
// Pointers come back as numbers; the types also allow bigint.
const c = lib.symbols as unknown as {
  [K in keyof typeof lib.symbols]: (...args: Parameters<(typeof lib.symbols)[K]>) => Pointer | null;
};

const text = (s: string | null) => (s === null ? null : Buffer.from(`${s}\0`, "utf8"));

function take(p: Pointer | null): string {
  if (p === null) return `{"error":{"kind":"internal","message":"no answer"}}`;
  const s = new CString(p).toString();
  c.ulana_string_free(p);
  return s;
}

/** A runtime over the real library, and how many views it holds. */
export function ffiRuntime(): NativeRuntime & { live: () => number } {
  const views = new Map<number, Pointer>();
  let last = 0;
  const released = (view: number) => `{"error":{"kind":"argument","message":"view ${view} was released; create it again"}}`;
  const withView = (view: number, call: (p: Pointer) => Pointer | null) => {
    const p = views.get(view);
    return p === undefined ? released(view) : take(call(p));
  };
  return {
    create(source, host, state) {
      const error = new BigUint64Array(1);
      const view = c.ulana_view_new(text(source), text(host), text(state), error);
      if (view === null) return take(Number(error[0]) as Pointer);
      views.set(++last, view);
      return `{"ok":${last}}`;
    },
    render: (view, data) => withView(view, (p) => c.ulana_view_render(p, text(data))),
    event: (view, version, id, value) => withView(view, (p) => c.ulana_view_event(p, version, text(id), text(value))),
    reload: (view, source) => withView(view, (p) => c.ulana_view_reload(p, text(source))),
    state: (view) => withView(view, (p) => c.ulana_view_state(p)),
    takeLogs: (view) => withView(view, (p) => c.ulana_view_take_logs(p)),
    release(view) {
      const p = views.get(view);
      if (p !== undefined) c.ulana_view_free(p);
      views.delete(view);
    },
    live: () => views.size,
  };
}
