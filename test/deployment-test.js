const assert = require('assert')
const app = require('../app.json')

module.exports = {
  herokuManifestTargetsSupportedRuntime() {
    assert.strictEqual(app.stack, 'heroku-24')
    assert.strictEqual(app.env.PRIVATE_TOKEN.generator, 'secret')
    assert.strictEqual(app.env.CHROME_PATH.value, 'chrome')
    assert.strictEqual(app.env.PORT, undefined)

    assert.deepStrictEqual(app.buildpacks, [
      { url: 'heroku-community/chrome-for-testing' },
      { url: 'heroku/nodejs' }
    ])
  }
}
