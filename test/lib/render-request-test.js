const assert = require('assert')
const http = require('http')
const { EventEmitter } = require('events')
const { setImmediate: nextTurn } = require('timers/promises')

// Load Express and JSDOM before testdouble starts intercepting module loads.
require('../../lib/server')

const ready = '<meta name="breezy-pdf-variable" content="ready">'
const pdf = { data: Buffer.from('%PDF').toString('base64') }

function deferred() {
  let finish
  const promise = new Promise(resolve => { finish = resolve })
  return { promise, resolve: finish }
}

module.exports = {
  beforeEach() {
    this.client = new EventEmitter()
    this.clientClosed = 0
    this.client.close = async () => { this.clientClosed++ }
    this.client.Network = { enable() {}, requestWillBeSent() {}, responseReceived() {}, loadingFailed() {} }
    this.client.Runtime = { enable() {}, evaluate: async () => ({}) }
    this.client.Page = {
      enable() {},
      getResourceTree: async () => ({ frameTree: { frame: { id: 'frame' } } }),
      addScriptToEvaluateOnNewDocument() {},
      setDocumentContent() {},
      loadEventFired() {},
      printToPDF:      async () => pdf
    }

    this.cdp = td.replace('chrome-remote-interface', async () => this.client)
    this.cdp.New = async () => ({ id: 'render-tab' })
    this.closed = []
    this.cdp.Close = async ({ id }) => this.closed.push(id)
    this.now = 0
    td.replace('perf_hooks', { performance: { now: () => this.now } })
    // Reload the dependency chain so each request uses this test's CDP client.
    td.replace('../../lib/pdf/chrome', require('../../lib/pdf/chrome'))
    td.replace('../../lib/render', require('../../lib/render'))

    const Server = require('../../lib/server')
    const server = new Server({ port: 0, renderTimeout: 100, privateToken: 'test-token' })
    this.statuses = []
    server.app.use((req, res, next) => {
      const status = res.status.bind(res)
      res.status = code => {
        this.statuses.push(code)
        return status(code)
      }
      next()
    })
    this.listener = server.start()
    this.post = (body, contentType = 'text/html') => new Promise((resolve, reject) => {
      const url = `http://127.0.0.1:${this.listener.address().port}/render/html`
      const headers = { Authorization: 'Bearer test-token' }
      if (contentType !== undefined) headers['Content-Type'] = contentType
      const request = http.request(url, { method: 'POST', headers }, res => {
        let text = ''
        res.on('data', chunk => { text += chunk })
        res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }))
      })
      request.on('error', reject)
      request.end(body)
    })
  },

  afterEach(done) {
    this.listener.close(done)
  },

  timesOutOnceEvenWhenPrintingFinishesLate(done) {
    const printing = deferred()
    let started = false
    this.client.Page.printToPDF = () => {
      started = true
      return printing.promise
    }
    this.post(ready).then(async response => {
      assert(started)
      assert.equal(response.status, 504)
      assert.equal(response.text, 'PDF generation timed out')
      assert.deepStrictEqual(this.closed, ['render-tab'])
      assert.equal(this.clientClosed, 1)

      printing.resolve(pdf)
      await nextTurn()
      assert.deepStrictEqual(this.statuses, [504])
    }).then(() => done(), done)
  },

  closesTabWhenPageNeverLoads(done) {
    this.client.Page.loadEventFired = () => new Promise(() => {})
    this.post(ready).then(response => {
      assert.equal(response.status, 504)
      assert.deepStrictEqual(this.closed, ['render-tab'])
    }).then(() => done(), done)
  },

  rejectsLatePrintBeforeTimeoutCallbackRuns(done) {
    this.client.Page.printToPDF = async () => {
      this.now += 101
      return pdf
    }
    this.post(ready).then(response => {
      assert.equal(response.status, 504)
      assert.deepStrictEqual(this.closed, ['render-tab'])
    }).then(() => done(), done)
  },

  timesOutWhenPrintingFailsAfterDeadline(done) {
    this.client.Page.printToPDF = async () => {
      this.now += 101
      throw new Error('Late failure')
    }
    this.post(ready).then(response => {
      assert.equal(response.status, 504)
      assert.deepStrictEqual(this.closed, ['render-tab'])
    }).then(() => done(), done)
  },

  failsWhenMainRequestFailsDuringTrigger(done) {
    this.client.Network.requestWillBeSent = handler => { this.requestStarted = handler }
    this.client.Network.loadingFailed = handler => { this.requestFailed = handler }
    this.client.Runtime.evaluate = async () => {
      this.requestStarted({ requestId: 'main' })
      this.requestFailed({ requestId: 'main', errorText: 'Connection reset' })
      return {}
    }
    this.post(ready).then(response => {
      assert.equal(response.status, 500)
      assert.deepStrictEqual(this.closed, ['render-tab'])
    }).then(() => done(), done)
  },

  timerCannotExtendDeadline(done) {
    this.client.Page.printToPDF = td.func()
    this.post('<meta name="breezy-pdf-timer" content="500">').then(response => {
      assert.equal(response.status, 504)
      assert.deepStrictEqual(this.closed, ['render-tab'])
      td.verify(this.client.Page.printToPDF(td.matchers.anything()), { times: 0 })
    }).then(() => done(), done)
  },

  closesTabCreatedAfterDeadline(done) {
    const opening = deferred()
    this.cdp.New = () => opening.promise
    this.post(ready).then(async response => {
      assert.equal(response.status, 504)
      opening.resolve({ id: 'render-tab' })
      await nextTurn()
      assert.deepStrictEqual(this.closed, ['render-tab'])
      assert.deepStrictEqual(this.statuses, [504])
    }).then(() => done(), done)
  },

  returnsPdfAndClosesTab(done) {
    this.post('<meta name="breezy-pdf-timer" content="1">').then(response => {
      assert.equal(response.status, 201)
      assert.equal(response.text, '%PDF')
      assert.equal(response.headers['content-type'], 'application/pdf')
      assert.match(response.headers['content-disposition'], /^attachment; filename="[^"]+\.pdf"$/)
      assert.match(response.text, /^%PDF/)
      assert.deepStrictEqual(this.closed, ['render-tab'])
    }).then(() => done(), done)
  },

  encodesFilenamesInContentDisposition(done) {
    const filenames = [
      ['report.v2.pdf', 'filename="report.v2.pdf"'],
      ['請求書.pdf', "filename*=UTF-8''%E8%AB%8B%E6%B1%82%E6%9B%B8.pdf"],
      ['report', 'filename="report.pdf"']
    ]

    Promise.all(filenames.map(([filename, expectedHeader]) => {
      return this.post(`<meta name="breezy-pdf-filename" content="${filename}"><meta name="breezy-pdf-timer" content="1">`).then(response => {
        assert.equal(response.status, 201)
        assert.match(response.headers['content-disposition'], /^attachment;/)
        assert(response.headers['content-disposition'].includes(expectedHeader))
      })
    })).then(() => done(), done)
  },

  acceptsSupportedContentTypes(done) {
    Promise.all(['text/html', 'text/plain', 'application/x-www-form-urlencoded'].map(contentType => {
      return this.post(ready, contentType).then(response => {
        assert.equal(response.status, 201)
      })
    })).then(() => done(), done)
  },

  rejectsMissingContentType(done) {
    this.post(ready, '').then(response => {
      assert.equal(response.status, 415)
      assert.deepStrictEqual(this.closed, [])
    }).then(() => done(), done)
  },

  rejectsOversizedBody(done) {
    this.post('x'.repeat(50 * 1024 * 1024 + 1)).then(response => {
      assert.equal(response.status, 413)
      assert.deepStrictEqual(this.closed, [])
    }).then(() => done(), done)
  },

  callbackIsInstalledBeforePageScripts(done) {
    let installed = false
    let scriptRan = false

    this.client.Page.addScriptToEvaluateOnNewDocument = async ({ source }) => {
      assert(source.includes('ready ='))
      installed = true
    }
    this.client.Page.setDocumentContent = async () => {
      assert(installed)
      scriptRan = true
    }
    this.client.Runtime.evaluate = async ({ expression }) => {
      if (!scriptRan) return {}
      assert(scriptRan)
      assert(expression.includes('__breezyPdfCallbackCalled'))
      return {}
    }

    this.post(`
      <meta name="breezy-pdf-callback" content="ready">
      <script>window.ready()</script>
    `).then(response => {
      assert.equal(response.status, 201, response.text)
    }).then(() => done(), done)
  },

  callbackCanBeCalledAfterPageLoad(done) {
    let callbackWaited = false

    this.client.Page.addScriptToEvaluateOnNewDocument = async () => {}
    this.client.Page.setDocumentContent = async () => {
      setTimeout(() => { callbackWaited = true }, 5)
    }
    this.client.Runtime.evaluate = async ({ expression }) => {
      if (!expression.includes('new Promise')) return {}
      await new Promise(resolve => setTimeout(resolve, 10))
      assert(callbackWaited)
      return {}
    }

    this.post('<meta name="breezy-pdf-callback" content="ready">').then(response => {
      assert.equal(response.status, 201)
    }).then(() => done(), done)
  },

  callbackTimesOutWhenNeverCalled(done) {
    this.client.Page.addScriptToEvaluateOnNewDocument = async () => {}
    this.client.Runtime.evaluate = async ({ expression }) => {
      if (!expression.includes('new Promise')) return {}
      return {
        exceptionDetails: {},
        result:           { value: 'CompletionTrigger timed out.' }
      }
    }

    this.post('<meta name="breezy-pdf-callback" content="ready">').then(response => {
      assert.equal(response.status, 500)
      assert.deepStrictEqual(this.closed, ['render-tab'])
    }).then(() => done(), done)
  },

  preservesOrdinaryErrors(done) {
    this.client.Page.printToPDF = async () => { throw new Error('Print failed') }
    this.post(ready).then(response => {
      assert.equal(response.status, 500)
      assert.deepStrictEqual(this.closed, ['render-tab'])
    }).then(() => done(), done)
  }
}
