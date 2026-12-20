module.exports = {
  extends: 'standard',
  rules:   {
    'key-spacing':                 ['error', { align: 'value' }],
    'space-before-function-paren': 0,
    'no-multi-spaces':             0
  },
  overrides: [{
    files:   ['test/**/*.js'],
    globals: {
      td:     'readonly',
      server: 'readonly'
    }
  }]
}
