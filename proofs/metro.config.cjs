const {getDefaultConfig} = require('expo/metro-config');
const config = getDefaultConfig(__dirname);
config.resolver.blockList = [/[/\\]\.local[/\\]/, /[/\\]evidence[/\\]/];
module.exports = config;
