// Expo's Metro config, plus `.luau` imports for the views that run on the
// device (src/device.ts). Those live in ../views, outside the workspace
// packages Metro watches, so it watches that folder too: saving a view there
// reaches the running app with Fast Refresh.
const path = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");
const { withUlana } = require("@zobeli/ulana-react-native-local/metro");

const config = withUlana(getDefaultConfig(__dirname));
config.watchFolders = [...(config.watchFolders ?? []), path.resolve(__dirname, "../views")];

module.exports = config;
