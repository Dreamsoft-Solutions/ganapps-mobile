const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname, { isCSSEnabled: true });

// Drizzle's generated `drizzle/migrations.js` imports the raw `.sql` migration
// files. Metro does not resolve that extension by default, so bundling fails with
// an unresolved-module error naming the .sql file rather than the missing config.
// Paired with babel-plugin-inline-import in babel.config.js, which turns the file
// contents into a string at build time. Both are required; either alone fails.
config.resolver.sourceExts.push('sql');

/** The 3D venue web viewer (assets/venue-3d/viewer.html) ships as an asset and loads in a WebView. */
config.resolver.assetExts.push('html');

module.exports = withNativeWind(config, { input: './src/global.css' });
