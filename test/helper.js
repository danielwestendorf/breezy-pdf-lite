Object.assign(global, {
  td:     require('testdouble'),
  server: {
    port:  9890,
    token: 'apisecret1234'
  }
})

module.exports = {
  beforeEach: function() {
  },

  afterEach: function() {
    td.reset()
  },

  beforeAll: () => {
  },

  afterAll: function() {
  }
}
