import { expect, test } from "bun:test";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";

import { UlanaLocalView } from "../src";

test("withUlana adds .luau and keeps the config's transformer for other files", () => {
  const { withUlana } = require("../metro.js");
  const upstream = join(import.meta.dir, "fixtures/upstream-transformer.js");
  const config = withUlana({
    transformer: { babelTransformerPath: upstream, other: 1 },
    resolver: { sourceExts: ["ts", "tsx", "js"] },
  });
  expect(config.resolver.sourceExts).toEqual(["ts", "tsx", "js", "luau"]);
  expect(config.transformer.other).toBe(1);
  expect(withUlana(config).resolver.sourceExts.filter((e: string) => e === "luau")).toHaveLength(1);

  const transformer = require(config.transformer.babelTransformerPath);
  const script = 'return function() return ui.text("say \\"hi\\"\\n") end\n';
  const luau = transformer.transform({ filename: "views/hi.luau", src: script });
  expect(luau.given.src).toBe(`export default ${JSON.stringify(script)};\n`);
  const module: { source?: string } = {};
  new Function("exports", luau.given.src.replace("export default", "exports.source ="))(module);
  expect(module.source).toBe(script);
  const ts = transformer.transform({ filename: "App.tsx", src: "const a = 1;" });
  expect(ts.given.src).toBe("const a = 1;");
  expect(transformer.getCacheKey()).toBe("upstream");
});

test("UlanaLocalView says how to get the runtime when the build lacks it", () => {
  const html = renderToStaticMarkup(<UlanaLocalView source="return function() return ui.text('hi') end" showErrors={false} />);
  expect(html).toContain("development build");
});
