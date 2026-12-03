// Lets an app import a view's script: `import counter from "./counter.luau"`
// gives its text. With Fast Refresh, saving the file swaps the script in the
// running view, which keeps its state.
//
//   // metro.config.js
//   const { getDefaultConfig } = require("expo/metro-config");
//   const { withUlana } = require("@zobeli/ulana-react-native-local/metro");
//   module.exports = withUlana(getDefaultConfig(__dirname));

/**
 * @template {{ transformer?: any; resolver?: any }} T
 * @param {T} config
 * @returns {T}
 */
function withUlana(config) {
  const transformer = config.transformer ?? {};
  const resolver = config.resolver ?? {};
  // The transformer passes every other file to the one the config had. Metro's
  // workers start after this runs, so they see the variable.
  const ours = require.resolve("./luau-transformer");
  if (transformer.babelTransformerPath && transformer.babelTransformerPath !== ours) {
    process.env.ULANA_UPSTREAM_TRANSFORMER = transformer.babelTransformerPath;
  }
  const sourceExts = resolver.sourceExts ?? ["js", "jsx", "json", "ts", "tsx"];
  return {
    ...config,
    transformer: { ...transformer, babelTransformerPath: ours },
    resolver: { ...resolver, sourceExts: sourceExts.includes("luau") ? sourceExts : [...sourceExts, "luau"] },
  };
}

module.exports = { withUlana };
