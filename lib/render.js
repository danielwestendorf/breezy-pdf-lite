const { setTimeout: delay } = require('timers/promises')
const htmlPdf           = require('html-pdf-chrome')
const debug             = require('debug')
const { randomUUID }    = require('crypto')
const meta              = require('./meta')
const PrintOptions      = require('./pdf/print-options')
const CompletionTrigger = require('./pdf/completion-trigger')
const Chrome            = require('./pdf/chrome')

module.exports = class Render {
  constructor(htmlString, options) {
    this.htmlString = htmlString
    this.options  = options || {}

    this.log = debug(this.options.log || 'breezy-pdf-lite:pdf')
  }

  toPdf() {
    return Chrome.withTab(this.options.timeout, (client, signal) => this.print(client, signal))
  }

  async print(client, signal) {
    const trigger = this.completionTrigger()
    const options = this.printOptions()
    this.log(`Generating PDF for HTML string with options: ${JSON.stringify(options)}`)

    const { Page, Runtime, Network } = client
    await Promise.all([Page.enable(), Runtime.enable(), Network.enable()])
    await trigger.init(client)
    const request = this.trackRequest(Network)
    await this.loadPage(Page)
    if (request.failure) throw request.failure
    if (signal.aborted) return

    if (trigger instanceof htmlPdf.CompletionTrigger.Timer) {
      // The library's timer keeps running after its tab closes.
      await delay(trigger.timeout, undefined, { signal })
    } else {
      const result = await trigger.wait(client)
      if (result.exceptionDetails) throw new Error(result.result.value)
    }

    if (signal.aborted) return
    if (request.failure) throw request.failure
    const pdf = await Page.printToPDF(options)
    if (request.failure) throw request.failure
    return new htmlPdf.CreateResult(pdf.data, request.response)
  }

  trackRequest(Network) {
    const request = {}
    Network.requestWillBeSent(event => {
      if (!request.id) request.id = event.requestId
    })
    Network.responseReceived(event => {
      if (event.requestId === request.id) request.response = event.response
    })
    Network.loadingFailed(event => {
      if (event.requestId === request.id) request.failure = new Error(event.errorText)
    })
    return request
  }

  async loadPage(Page) {
    const html = this.htmlString
    if (/^(https?|file|data):/i.test(html)) {
      const loaded = Page.loadEventFired()
      const { errorText } = await Page.navigate({ url: html })
      if (errorText) throw new Error(errorText)
      await loaded
    } else {
      const { frameTree } = await Page.getResourceTree()
      await Promise.all([
        Page.loadEventFired(),
        Page.setDocumentContent({ html, frameId: frameTree.frame.id })
      ])
    }
  }

  meta() {
    if (this.metadata === undefined) {
      const parsed = meta.parse(this.htmlString)
      this.metadata = parsed.metadata
      this.htmlString = parsed.htmlString
    }

    return this.metadata
  }

  filename() {
    const filename = this.meta().filename || randomUUID()
    return filename.replace(/\.pdf$/i, '') + '.pdf'
  }

  printOptions() {
    return new PrintOptions(this.meta()).build()
  }

  completionTrigger() {
    return new CompletionTrigger(this.meta()).build()
  }
}

module.exports.TimeoutError = Chrome.TimeoutError
