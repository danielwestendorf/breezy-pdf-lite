const assert = require('assert')
const { execFileSync, spawn } = require('child_process')
const { once } = require('events')
const { mkdtempSync, readFileSync, rmSync, writeFileSync } = require('fs')
const http = require('http')
const { tmpdir } = require('os')
const { join } = require('path')
const { performance } = require('perf_hooks')
const { setTimeout: delay } = require('timers/promises')
const { Launcher, getChromePath } = require('chrome-launcher')
const Server = require('../../lib/server')

const host = '127.0.0.1'
const privateToken = 'browser-suite-token'
const authorized = { Authorization: `Bearer ${privateToken}` }
const renderTimeout = 4000

function startChrome(profile) {
  const chrome = spawn(process.env.CHROME_PATH || getChromePath(), [
    ...Launcher.defaultFlags(),
    '--headless',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--remote-debugging-port=0',
    `--user-data-dir=${profile}`,
    'about:blank'
  ], { detached: true, stdio: ['ignore', 'ignore', 'pipe'] })

  const closed = new Promise(resolve => chrome.once('close', resolve))
  let stderr = ''
  let timer
  let stopping = false
  const port = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Chrome did not start: ${stderr}`)), 15000)
    chrome.once('error', reject)
    chrome.once('close', () => reject(new Error(`Chrome exited before starting: ${stderr}`)))
    chrome.stderr.on('data', chunk => {
      stderr = (stderr + chunk).slice(-8192)
      const match = stderr.match(/DevTools listening on ws:\/\/127\.0\.0\.1:(\d+)\//)
      if (match) resolve(Number(match[1]))
    })
  }).finally(() => clearTimeout(timer))

  return {
    port,
    async stop() {
      if (!stopping && chrome.pid) {
        // Kill the isolated process group, which includes Chrome's renderer processes.
        try {
          process.kill(-chrome.pid, 'SIGKILL')
        } catch (error) {
          if (error.code !== 'ESRCH') throw error
        }
        stopping = true
      }
      await closed
    }
  }
}

function request(port, path, { method = 'GET', headers, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      host,
      port,
      path,
      method,
      headers,
      signal: AbortSignal.timeout(renderTimeout + 3000)
    }, res => {
      const chunks = []
      res.on('data', chunk => chunks.push(chunk))
      res.once('error', reject)
      res.once('end', () => resolve({
        status:  res.statusCode,
        headers: res.headers,
        body:    Buffer.concat(chunks)
      }))
    })
    req.once('error', reject)
    req.end(body)
  })
}

function fixture(name) {
  return readFileSync(join(__dirname, 'fixtures', name + '.html'))
}

function assertPdf(response, text, profile) {
  assert.strictEqual(response.status, 201, response.body.toString().slice(0, 200))
  assert.strictEqual(response.headers['content-type'], 'application/pdf')
  assert.strictEqual(response.body.subarray(0, 5).toString(), '%PDF-')
  const pdfPath = join(profile, 'response.pdf')
  writeFileSync(pdfPath, response.body)
  const extracted = execFileSync('pdftotext', [pdfPath, '-'], {
    timeout:  10000,
    encoding: 'utf8'
  })
  assert(extracted.includes(text), `Expected PDF to contain "${text}", got "${extracted.trim()}"`)
}

async function run() {
  const profile = mkdtempSync(join(tmpdir(), 'breezy-pdf-browser-'))
  let chrome
  let listener
  const interrupt = () => {
    process.exitCode = 1
    chrome.stop().catch(console.error)
  }

  try {
    chrome = startChrome(profile)
    process.once('SIGINT', interrupt)
    process.once('SIGTERM', interrupt)
    const chromePort = await chrome.port
    listener = new Server({ host, port: 0, chromePort, privateToken, renderTimeout }).start()
    await once(listener, 'listening')

    const tabIds = async () => {
      const { status, body } = await request(chromePort, '/json/list')
      assert.strictEqual(status, 200)
      return JSON.parse(body).filter(tab => tab.type === 'page').map(tab => tab.id).sort()
    }

    const baselineTabs = await tabIds()

    const check = async (name, test) => {
      try {
        await test()
        // CDP tab closure runs asynchronously after the HTTP render completes.
        const deadline = performance.now() + 2000
        let tabs = await tabIds()
        while (tabs.join() !== baselineTabs.join() && performance.now() < deadline) {
          await delay(25)
          tabs = await tabIds()
        }
        assert.deepStrictEqual(tabs, baselineTabs, 'Chrome left a render tab open')
      } catch (error) {
        throw new Error(name, { cause: error })
      }
      console.log(`PASS ${name}`)
    }

    const post = (html, headers = Object.assign({ 'Content-Type': 'text/html' }, authorized)) => {
      return request(listener.address().port, '/render/html', {
        method:  'POST',
        body:    html,
        headers: Object.assign({ 'Content-Length': Buffer.byteLength(html) }, headers)
      })
    }

    await check('renders a PDF with a zero timer and the requested download filename', async () => {
      // The render deadline is shorter than the default five-second timer.
      const response = await post(fixture('render'))
      assertPdf(response, 'Chrome-generated PDF', profile)
      assert.strictEqual(response.headers['content-disposition'], 'attachment; filename="browser-test.pdf"')
    })

    const renderWithFilename = name => post(fixture('render').toString('utf8')
      .replace('content="browser-test"', `content="${name}"`))

    await check('preserves a dotted PDF filename', async () => {
      const response = await renderWithFilename('report.v2.pdf')
      assertPdf(response, 'Chrome-generated PDF', profile)
      assert.strictEqual(response.headers['content-disposition'], 'attachment; filename="report.v2.pdf"')
    })

    await check('encodes a Unicode PDF filename', async () => {
      const response = await renderWithFilename('請求書.pdf')
      assertPdf(response, 'Chrome-generated PDF', profile)
      const disposition = response.headers['content-disposition']
      assert.match(disposition, /^attachment;/)
      const extended = /;\s*filename\*=UTF-8''([^;]+)/i.exec(disposition)
      assert(extended, 'Expected a UTF-8 filename in Content-Disposition')
      assert.strictEqual(decodeURIComponent(extended[1]), '請求書.pdf')
    })

    await check('rejects missing and incorrect credentials', async () => {
      const html = fixture('render')
      const headers = { 'Content-Type': 'text/html' }
      assert.strictEqual((await post(html, headers)).status, 401)
      headers.Authorization = 'Bearer incorrect'
      assert.strictEqual((await post(html, headers)).status, 401)
    })

    await check('rejects a request without a Content-Type', async () => {
      const response = await post(fixture('render'), authorized)
      assert.strictEqual(response.status, 415)
    })

    await check('waits for a completion event on the document', async () => {
      assertPdf(await post(fixture('document-event')), 'Document event completed', profile)
    })

    await check('waits for a completion event on a selected element', async () => {
      assertPdf(await post(fixture('element-event')), 'Element event completed', profile)
    })

    await check('waits for a nested element to be inserted', async () => {
      assertPdf(await post(fixture('nested-element')), 'Nested element inserted', profile)
    })

    await check('waits for a direct child to be inserted', async () => {
      assertPdf(await post(fixture('direct-element')), 'Direct element inserted', profile)
    })

    await check('accepts an inline completion callback before page load', async () => {
      assertPdf(await post(fixture('inline-callback')), 'Inline callback completed', profile)
    })

    await check('waits for a delayed completion callback', async () => {
      assertPdf(await post(fixture('delayed-callback')), 'Delayed callback completed', profile)
    })

    await check('fails when a completion callback is never called', async () => {
      const started = performance.now()
      assert.strictEqual((await post(fixture('missing-callback'))).status, 500)
      assert(performance.now() - started >= 400, 'Callback failed before its 500 ms timeout')
    })

    await check('enforces the render deadline when completion never occurs', async () => {
      const response = await post(fixture('deadline'))
      assert.strictEqual(response.status, 504)
      assert.strictEqual(response.body.toString(), 'PDF generation timed out')
    })
  } finally {
    try {
      if (listener && listener.listening) {
        await new Promise((resolve, reject) => listener.close(error => error ? reject(error) : resolve()))
      }
    } finally {
      try {
        if (chrome) await chrome.stop()
      } finally {
        process.removeListener('SIGINT', interrupt)
        process.removeListener('SIGTERM', interrupt)
        rmSync(profile, { recursive: true, force: true })
      }
    }
  }
}

run().catch(error => {
  console.error(error)
  process.exitCode = 1
})
