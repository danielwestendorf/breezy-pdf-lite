const assert = require('assert')
const { JSDOM } = require('jsdom')
const Chrome = require('chrome-launcher')
const CDP = require('chrome-remote-interface')
const CompletionTrigger = require('../../../lib/pdf/completion-trigger')

let chrome

function browserRuntime(html, dispatch) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' })

  return {
    evaluate: async ({ expression }) => {
      const result = dom.window.eval(expression)
      dispatch(dom.window.document)
      await result
      return {}
    }
  }
}

async function openPage() {
  const tab = await CDP.New({ port: chrome.port })
  const client = await CDP({ port: chrome.port, target: tab })
  await Promise.all([client.Page.enable(), client.Runtime.enable()])
  return { client, tab }
}

async function loadPage(client, html) {
  const loaded = client.Page.loadEventFired()
  const { frameTree } = await client.Page.getResourceTree()
  await client.Page.setDocumentContent({ html, frameId: frameTree.frame.id })
  await loaded
}

async function closePage(page) {
  await CDP.Close({ port: chrome.port, id: page.tab.id })
  await page.client.close()
}

module.exports = {
  async listensOnDocument() {
    const trigger = new CompletionTrigger({ event: 'ready', timeout: 100 }).build()
    const runtime = browserRuntime('<p>Ready</p>', document => {
      document.dispatchEvent(new document.defaultView.Event('ready'))
    })

    assert.deepStrictEqual(await trigger.wait({ Runtime: runtime }), {})
  },

  async listensOnSelectedElement() {
    const trigger = new CompletionTrigger({
      event:   'ready',
      element: '#target',
      timeout: 100
    }).build()
    const runtime = browserRuntime('<div id="target"></div>', document => {
      document.querySelector('#target').dispatchEvent(new document.defaultView.Event('ready'))
    })

    assert.deepStrictEqual(await trigger.wait({ Runtime: runtime }), {})
  },

  beforeAll(done) {
    Chrome.launch({
      chromeFlags: ['--headless', '--disable-gpu', '--no-sandbox']
    }).then(instance => {
      chrome = instance
      done()
    }).catch(done)
  },

  afterAll(done) {
    if (chrome) chrome.kill()
    done()
  },

  immediateCallback(done) {
    openPage().then(async page => {
      const trigger = new CompletionTrigger({ callback: 'ready', timeout: 100 }).build()
      await trigger.init(page.client)
      await loadPage(page.client, '<script>window.ready()</script>')
      const result = await trigger.wait(page.client)

      assert(!result.exceptionDetails)
      await closePage(page)
    }).then(() => done(), done)
  },

  delayedCallback(done) {
    openPage().then(async page => {
      const trigger = new CompletionTrigger({ callback: 'ready', timeout: 100 }).build()
      await trigger.init(page.client)
      await loadPage(page.client, '<script>setTimeout(() => window.ready(), 10)</script>')
      const result = await trigger.wait(page.client)

      assert(!result.exceptionDetails)
      await closePage(page)
    }).then(() => done(), done)
  },

  callbackTimeout(done) {
    openPage().then(async page => {
      const trigger = new CompletionTrigger({ callback: 'ready', timeout: 10 }).build()
      await trigger.init(page.client)
      await loadPage(page.client, '<p>Never ready</p>')
      const result = await trigger.wait(page.client)

      assert(result.exceptionDetails)
      await closePage(page)
    }).then(() => done(), done)
  }
}
