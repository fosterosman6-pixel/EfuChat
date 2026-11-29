const expo = require('eslint-config-expo/flat');

module.exports = [...expo, { ignores: ['dist/*', 'admin/*', 'functions/*', 'rules-test/*', 'token-worker/*'] }];
