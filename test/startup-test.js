const assert = require('assert')
const http = require('http')
const { callbackify } = require('util')
const Server = require('../lib/server')
const Render = require('../lib/render')

function request(port, method, path, headers) {
  return new Promise((resolve, reject) => {
    const req = http.request({ host: '127.0.0.1', port, method, path, headers }, (res) => {
      res.resume()
      resolve(res.statusCode)
    })
    req.on('error', reject)
    req.end(method === 'POST' ? '<p>Hello</p>' : undefined)
  })
}

module.exports = {
  beforeEach() {
    td.replace(process, 'env', Object.assign({}, process.env, { PORT: '0' }))
    td.replace('chrome-launcher', { launch: td.func() })
  },

  missingToken() {
    delete process.env.PRIVATE_TOKEN
    assert.throws(() => require('../index'), /PRIVATE_TOKEN/)
  },

  emptyToken() {
    process.env.PRIVATE_TOKEN = ''
    assert.throws(() => require('../index'), /PRIVATE_TOKEN/)
  },

  whitespaceToken() {
    process.env.PRIVATE_TOKEN = '   '
    assert.throws(() => require('../index'), /PRIVATE_TOKEN/)
  },

  configuredToken: callbackify(async function() {
    process.env.PRIVATE_TOKEN = server.token
    td.replace(Render.prototype, 'toPdf', async () => ({ toBuffer: () => Buffer.from('PDF') }))

    const listener = new Server().start()
    try {
      const port = listener.address().port
      const render = (headers) => request(port, 'POST', '/render/html', headers)

      assert.strictEqual(await request(port, 'GET', '/health'), 200)
      assert.strictEqual(await render(), 401)
      assert.strictEqual(await render({ Authorization: 'Bearer wrong' }), 401)
      assert.strictEqual(await render({
        Authorization:  'Bearer ' + server.token,
        'Content-Type': 'text/html'
      }), 201)
    } finally {
      listener.close()
    }
  })
}
