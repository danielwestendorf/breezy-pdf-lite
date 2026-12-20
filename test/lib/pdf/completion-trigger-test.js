const assert = require('assert')
const { JSDOM } = require('jsdom')

function runTrigger(trigger, html, mutate) {
  const dom = new JSDOM(html, { runScripts: 'outside-only' })
  const runtime = {
    evaluate: ({ expression }) => dom.window.eval(expression)
  }

  const result = trigger.wait({ Runtime: runtime })
  mutate(dom.window.document)

  return result.finally(() => dom.window.close())
}

module.exports = {
  beforeEach() {
    this.htmlPdf           = td.replace('html-pdf-chrome')
    this.CompletionTrigger = require('../../../lib/pdf/completion-trigger')
    this.Trigger           = td.constructor()
  },

  build: {
    callback() {
      this.htmlPdf.CompletionTrigger.Callback = this.Trigger

      new this.CompletionTrigger({
        callback: 'foo',
        timeout:  1
      }).build()

      td.verify(new this.Trigger('foo', 1))
    },

    element() {
      const trigger = new this.CompletionTrigger({
        element: '#last-page > #last-element',
        timeout: 100
      }).build()

      assert.strictEqual(typeof trigger.init, 'function')

      return runTrigger(trigger, '<div id="last-page"></div>', document => {
        const child = document.createElement('div')
        child.id = 'last-element'
        document.getElementById('last-page').appendChild(child)
      })
    },

    directInsertion() {
      const trigger = new this.CompletionTrigger({
        element: '#last-element',
        timeout: 100
      }).build()

      return runTrigger(trigger, '', document => {
        const child = document.createElement('div')
        child.id = 'last-element'
        document.body.appendChild(child)
      })
    },

    existingElement() {
      const trigger = new this.CompletionTrigger({
        element: '#last-element',
        timeout: 100
      }).build()

      return runTrigger(trigger, '<div id="last-element"></div>', () => {})
    },

    timeout() {
      const trigger = new this.CompletionTrigger({
        element: '#last-element',
        timeout: 1
      }).build()

      return runTrigger(trigger, '', () => {}).then(
        () => assert.fail('expected the element trigger to time out'),
        error => assert.strictEqual(error, 'CompletionTrigger timed out.')
      )
    },

    event() {
      this.htmlPdf.CompletionTrigger.Event = this.Trigger

      new this.CompletionTrigger({
        event:   'foo',
        element: 'body',
        timeout: 1
      }).build()

      td.verify(new this.Trigger('foo', 'body', 1))
    },

    documentEvent() {
      let evaluation
      const Runtime = { evaluate(value) { evaluation = value } }
      const trigger = new this.CompletionTrigger({
        event:   'foo',
        timeout: 1
      }).build()

      trigger.wait({ Runtime })

      assert.strictEqual(evaluation.awaitPromise, true)
      assert.match(evaluation.expression, /document\.addEventListener\("foo"/)
    },

    variable() {
      this.htmlPdf.CompletionTrigger.Variable = this.Trigger

      new this.CompletionTrigger({
        variable: 'foo',
        timeout:  1
      }).build()

      td.verify(new this.Trigger('foo', 1))
    },

    timer() {
      this.htmlPdf.CompletionTrigger.Timer = this.Trigger

      new this.CompletionTrigger({
        timer: 1
      }).build()

      td.verify(new this.Trigger(1))
    },

    zeroTimer() {
      this.htmlPdf.CompletionTrigger.Timer = this.Trigger

      new this.CompletionTrigger({
        timer: 0
      }).build()

      td.verify(new this.Trigger(0))
    },

    malformedTimer() {
      this.htmlPdf.CompletionTrigger.Timer = this.Trigger

      new this.CompletionTrigger({
        timer: ' '
      }).build()

      td.verify(new this.Trigger(5000))
    },

    malformedNumericPrefixTimer() {
      this.htmlPdf.CompletionTrigger.Timer = this.Trigger

      new this.CompletionTrigger({
        timer: '0oops'
      }).build()

      td.verify(new this.Trigger(5000))
    },

    defaultTrigger() {
      this.htmlPdf.CompletionTrigger.Timer = this.Trigger

      new this.CompletionTrigger({}).build()

      td.verify(new this.Trigger(5000))
    }
  }
}
