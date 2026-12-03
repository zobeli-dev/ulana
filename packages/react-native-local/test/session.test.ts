// LocalSession and LocalView with the real Rust runtime (test/ffi.ts).

import { describe, expect, test } from "bun:test";

import { LocalSession, LocalView, UlanaError, isLocalAvailable } from "../src";
import type { Block, Frame } from "@zobeli/ulana-react-native";
import { ffiRuntime } from "./ffi";

const COUNTER = `
return function(data)
	local n = ui.state("n", 0)
	print("render", n:get())
	return ui.stack{
		ui.text((data and data.label or "n") .. "=" .. n:get()),
		ui.button{ "+", on_press = function() n:set(n:get() + 1) end },
	}
end
`;

/** The first text in a frame. */
function said(frame: Frame | null): string | undefined {
  const find = (b: Block): string | undefined => {
    if (b.type === "text") return b.text;
    if ("children" in b && Array.isArray(b.children)) {
      for (const child of b.children as Block[]) {
        const t = find(child);
        if (t !== undefined) return t;
      }
    }
    return undefined;
  };
  return frame ? find(frame.root) : undefined;
}

/** Press the first button. */
function press(session: LocalSession) {
  const frame = session.getSnapshot().frame!;
  const root = frame.root as Extract<Block, { type: "stack" }>;
  const button = root.children.find((b) => b.type === "button") as Extract<Block, { type: "button" }>;
  const action = button.action as { kind: "event"; id: string };
  session.send(frame.version, action.id, null);
}

describe("LocalSession", () => {
  test("renders when it opens and after each event", () => {
    const runtime = ffiRuntime();
    const states: unknown[] = [];
    const s = new LocalSession(COUNTER, { data: { label: "count" }, onState: (st) => states.push(st) }, runtime);
    expect(s.getSnapshot().frame).toBeNull();
    s.open();
    expect(said(s.getSnapshot().frame)).toBe("count=0");
    press(s);
    press(s);
    expect(said(s.getSnapshot().frame)).toBe("count=2");
    expect(s.state()).toEqual({ n: 2 });
    expect(states.at(-1)).toEqual({ n: 2 });
    expect(s.getSnapshot().logs).toEqual(["render\t0", "render\t1", "render\t2"]);
    expect(s.getSnapshot().error).toBeNull();
  });

  test("a press on an old frame is dropped without an error", () => {
    const s = new LocalSession(COUNTER, {}, ffiRuntime());
    s.open();
    const old = s.getSnapshot().frame!;
    press(s);
    s.send(old.version, "h1", null);
    expect(said(s.getSnapshot().frame)).toBe("n=1");
    expect(s.getSnapshot().error).toBeNull();
  });

  test("a new script keeps the state; a broken one keeps the last frame", () => {
    const s = new LocalSession(COUNTER, {}, ffiRuntime());
    let changes = 0;
    s.subscribe(() => changes++);
    s.open();
    press(s);

    s.setSource(COUNTER.replace('"="', '": "'));
    expect(said(s.getSnapshot().frame)).toBe("n: 1");

    s.setSource("return function( end");
    expect(s.getSnapshot().error).toContain("syntax");
    expect(said(s.getSnapshot().frame)).toBe("n: 1");
    press(s);
    expect(said(s.getSnapshot().frame)).toBe("n: 2");

    s.setSource(COUNTER);
    expect(s.getSnapshot().error).toBeNull();
    expect(said(s.getSnapshot().frame)).toBe("n=2");

    // Undoing a broken save goes back to the script that runs.
    s.setSource("return function( end");
    expect(s.getSnapshot().error).toContain("syntax");
    s.setSource(COUNTER);
    expect(s.getSnapshot().error).toBeNull();
    expect(said(s.getSnapshot().frame)).toBe("n=2");
    const before = changes;
    s.setSource(COUNTER);
    expect(changes).toBe(before);
  });

  test("new data renders again; equal data does nothing", () => {
    const s = new LocalSession(COUNTER, { data: { label: "a" } }, ffiRuntime());
    s.open();
    const version = s.getSnapshot().frame!.version;
    s.setData({ label: "a" });
    expect(s.getSnapshot().frame!.version).toBe(version);
    s.setData({ label: "b" });
    expect(said(s.getSnapshot().frame)).toBe("b=0");
  });

  test("a block the host does not accept is refused until the host accepts it", () => {
    const source = `return function() local n = ui.state("n", 3)
      return ui.stack{ ui.text("n=" .. n:get()), ui.custom("calendar") } end`;
    const runtime = ffiRuntime();
    const s = new LocalSession(source, {}, runtime);
    s.open();
    expect(s.getSnapshot().frame).toBeNull();
    expect(s.getSnapshot().error).toContain("root.children[1]");
    s.setHost({ blocks: ["calendar"] });
    expect(s.getSnapshot().error).toBeNull();
    expect(said(s.getSnapshot().frame)).toBe("n=3");
    expect(runtime.live()).toBe(1);
  });

  test("close frees the runtime and open picks up the state", () => {
    const runtime = ffiRuntime();
    const s = new LocalSession(COUNTER, { state: { n: 40 } }, runtime);
    s.open();
    press(s);
    s.close();
    expect(runtime.live()).toBe(0);
    expect(said(s.getSnapshot().frame)).toBe("n=41");
    s.open();
    expect(runtime.live()).toBe(1);
    press(s);
    expect(said(s.getSnapshot().frame)).toBe("n=42");
    s.reset();
    expect(said(s.getSnapshot().frame)).toBe("n=0");
    s.close();
    expect(runtime.live()).toBe(0);
  });

  test("a script that does not load can be fixed by the next one", () => {
    const s = new LocalSession("return 1 +", {}, ffiRuntime());
    s.open();
    expect(s.getSnapshot().error).toContain("syntax");
    s.setSource(COUNTER);
    expect(s.getSnapshot().error).toBeNull();
    expect(said(s.getSnapshot().frame)).toBe("n=0");
  });

  test("without the native module it says how to get it", () => {
    expect(isLocalAvailable()).toBe(false);
    const s = new LocalSession(COUNTER);
    expect(s.available).toBe(false);
    s.open();
    expect(s.getSnapshot().frame).toBeNull();
    expect(s.getSnapshot().error).toContain("development build");
  });
});

describe("LocalView", () => {
  test("throws UlanaError with the runtime's kind", () => {
    const runtime = ffiRuntime();
    try {
      LocalView.create("while true do end", {}, runtime);
      throw new Error("expected a timeout");
    } catch (e) {
      expect(e).toBeInstanceOf(UlanaError);
      expect((e as UlanaError).kind).toBe("timeout");
    }
    const view = LocalView.create(COUNTER, { state: { n: 1 } }, runtime);
    expect(said(view.render())).toBe("n=1");
    expect(() => view.event(1, "h9")).toThrow(/h9/);
    view.release();
    expect(view.released).toBe(true);
    expect(() => view.render()).toThrow(/released/);
    expect(() => LocalView.create(COUNTER)).toThrow(/development build/);
  });
});
