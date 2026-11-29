const expo = require('eslint-config-expo/flat');

module.exports = [
  ...expo,
  { ignores: ['dist/*', 'admin/*', 'functions/*', 'rules-test/*', 'token-worker/*'] },
  {
    rules: {
      // Apostrophes and quotes in React Native text render correctly; the rule is for web HTML.
      'react/no-unescaped-entities': 'off',
      // False positive: expo-notifications exports these Android enums at runtime.
      'import/namespace': 'off',
      // New React-compiler rules. They flag patterns that work today (state set in effects, refs read
      // in render). Rewriting them changes how screens behave and there is no device test yet, so they
      // are warnings, to be fixed screen by screen.
      'react-hooks/refs': 'warn',
      'react-hooks/set-state-in-effect': 'warn',
      'react-hooks/immutability': 'warn',
      'react-hooks/purity': 'warn',
    },
  },
];
