const assert = require('assert')
const { JSDOM } = require('jsdom')
const CompletionTrigger = require('../../../lib/pdf/completion-trigger')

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
  }
}
