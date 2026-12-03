// Metro's Babel transformer for `.luau` files: the module's default export is
// the file's text. Other files go to the transformer the config had (see
// `metro.js`), or Expo's, or React Native's.

function upstream() {
  const candidates = [
    process.env.ULANA_UPSTREAM_TRANSFORMER,
    "@expo/metro-config/babel-transformer",
    "@react-native/metro-babel-transformer",
  ];
  for (const name of candidates) {
    if (!name) continue;
    try {
      return require(require.resolve(name, { paths: [process.cwd(), __dirname] }));
    } catch {
      // Try the next one.
    }
  }
  throw new Error("[ulana] no Babel transformer for Metro was found; install expo or @react-native/metro-babel-transformer");
}

const base = upstream();

module.exports = {
  ...base,
  transform(args) {
    if (args.filename.endsWith(".luau")) {
      return base.transform({ ...args, src: `export default ${JSON.stringify(args.src)};\n` });
    }
    return base.transform(args);
  },
};
