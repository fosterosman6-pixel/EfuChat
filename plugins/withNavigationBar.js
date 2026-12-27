// Android: stop the system navigation bar from drawing a dark scrim over the app's navy bar.
// With edge-to-edge on, the phone's bottom strip shows whatever the app draws behind it.
const { withAndroidStyles } = require('expo/config-plugins');

const ITEMS = {
  'android:navigationBarColor': '#0A1F44',
  'android:navigationBarContrastEnforced': 'false',
  'android:windowLightNavigationBar': 'false',
};

module.exports = function withNavigationBar(config) {
  return withAndroidStyles(config, (cfg) => {
    const styles = cfg.modResults.resources.style || [];
    const theme = styles.find((s) => s.$ && s.$.name === 'AppTheme');
    if (!theme) return cfg;
    theme.item = (theme.item || []).filter((i) => !(i.$ && ITEMS[i.$.name] !== undefined));
    for (const [name, value] of Object.entries(ITEMS)) {
      theme.item.push({ _: value, $: { name } });
    }
    return cfg;
  });
};
