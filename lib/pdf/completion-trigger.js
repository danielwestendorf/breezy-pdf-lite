const htmlPdf = require('html-pdf-chrome')
const debug   = require('debug')

class DocumentEventTrigger {
  constructor(event, timeout) {
    this.event = event
    this.timeout = timeout
    this.timeoutMessage = 'CompletionTrigger timed out.'
  }

  init() {
    return Promise.resolve()
  }

  wait(client) {
    const event = JSON.stringify(this.event)
    const timeoutMessage = JSON.stringify(this.timeoutMessage)

    return client.Runtime.evaluate({
      awaitPromise: true,
      expression:   `
        new Promise((resolve, reject) => {
          document.addEventListener(${event}, resolve, { once: true });
          setTimeout(() => reject(${timeoutMessage}), ${this.timeout});
        })`
    })
  }
}

class ElementCompletionTrigger {
  constructor(cssSelector, timeout) {
    this.cssSelector = cssSelector
    this.timeout = timeout
  }

  init() {
    return Promise.resolve()
  }

  wait(client) {
    const selector = JSON.stringify(this.cssSelector)
    const timeout  = this.timeout

    return client.Runtime.evaluate({
      awaitPromise: true,
      expression:   `
        new Promise((resolve, reject) => {
          const observer = new MutationObserver(() => {
            if (document.querySelector(${selector})) {
              observer.disconnect()
              resolve()
            }
          })

          if (document.querySelector(${selector})) {
            resolve()
            return
          }

          observer.observe(document.body, { childList: true, subtree: true })
          setTimeout(() => {
            observer.disconnect()
            reject('CompletionTrigger timed out.')
          }, ${timeout})
        })`
    })
  }
}

class Callback {
  constructor(callbackName, timeout) {
    const trigger = new htmlPdf.CompletionTrigger.Callback(callbackName, timeout)
    this.callbackName = trigger.callbackName
    this.timeout = trigger.timeout
    this.timeoutMessage = trigger.timeoutMessage
    this.calledFlag = '__breezyPdfCallbackCalled'
  }

  async init(client) {
    const callback = this.callbackName || 'htmlPdfCb'
    const source = `
      window.${this.calledFlag} = false
      ${callback} = () => { window.${this.calledFlag} = true }
    `

    await client.Page.addScriptToEvaluateOnNewDocument({ source })
    await client.Runtime.evaluate({ expression: source })
  }

  async wait(client) {
    const callback = this.callbackName || 'htmlPdfCb'
    const { Runtime } = client

    return Runtime.evaluate({
      awaitPromise: true,
      expression:   `
        new Promise((resolve, reject) => {
          if (window.${this.calledFlag}) return resolve()
          ${callback} = () => {
            window.${this.calledFlag} = true
            resolve()
          }
          setTimeout(() => reject('${this.timeoutMessage}'), ${this.timeout})
        })
      `
    })
  }
}

module.exports = class CompletionTrigger {
  constructor(options) {
    this.options = options || {}

    this.log = debug(options.log || 'breezy-pdf-lite:pdf:completion-triggers')
  }

  build() {
    if (this.options.callback) {
      return this.buildCallbackTrigger()
    } else if (this.options.event) {
      return this.buildEventTrigger()
    } else if (this.options.element) {
      return this.buildElementTrigger()
    } else if (this.options.variable) {
      return this.buildVariableTrigger()
    } else {
      return this.buildTimerTrigger()
    }
  }

  // Private

  buildCallbackTrigger() {
    const callback = this.options.callback || 'breezyPdf'
    const timeout  = parseInt(this.options.timeout) || 5000

    this.log(`Callback trigger specified: callback=${callback} timeout=${timeout}`)
    return new Callback(callback, timeout)
  }

  buildElementTrigger() {
    const element = this.options.element || 'footer'
    const timeout = parseInt(this.options.timeout) || 5000

    this.log(`Element trigger specified: element=${element} timeout=${timeout}`)
    return new ElementCompletionTrigger(element, timeout)
  }

  buildEventTrigger() {
    const event   = this.options.event || 'load'
    const timeout = parseInt(this.options.timeout) || 5000

    if (this.options.element) {
      this.log(`Event trigger specified: event=${event} element=${this.options.element} timeout=${timeout}`)
      return new htmlPdf.CompletionTrigger.Event(event, this.options.element, timeout)
    }

    this.log(`Event trigger specified: event=${event} element=document timeout=${timeout}`)
    return new DocumentEventTrigger(event, timeout)
  }

  buildVariableTrigger() {
    const variable = this.options.variable || 'breezyPDF'
    const timeout  = parseInt(this.options.timeout) || 5000

    this.log(`Variable trigger specified: variable=${variable} timeout=${timeout}`)
    return new htmlPdf.CompletionTrigger.Variable(variable, timeout)
  }

  buildTimerTrigger() {
    const timerValue = this.options.timer
    const parsedTimer = timerValue === undefined || timerValue === null ||
      (typeof timerValue === 'string' && timerValue.trim() === '')
      ? NaN
      : Number(timerValue)
    const timer = Number.isFinite(parsedTimer) ? parsedTimer : 5000

    this.log(`Timer trigger specified: timeout=${timer}`)
    return new htmlPdf.CompletionTrigger.Timer(timer)
  }
}
