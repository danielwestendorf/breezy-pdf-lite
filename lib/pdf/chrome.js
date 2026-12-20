const CDP = require('chrome-remote-interface')
const { performance } = require('perf_hooks')
const log = require('debug')('breezy-pdf-lite:chrome')

class TimeoutError extends Error {}

// html-pdf-chrome's own timeout starts after the tab and connection are open.
// Own both resources so the same deadline can interrupt setup and printing.
async function withTab({ timeout = 240000, chromePort }, render) {
  const expiresAt = performance.now() + timeout
  const timeoutError = new TimeoutError(`Render timed out after ${timeout}ms`)
  const controller = new AbortController()
  const { signal } = controller
  let timer
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(timeoutError), timeout)
  })

  async function run() {
    const tab = await CDP.New({ port: chromePort })
    const closeTab = () => CDP.Close({ port: chromePort, id: tab.id }).catch(log)
    if (signal.aborted) return closeTab()
    signal.addEventListener('abort', closeTab)

    const client = await CDP({ port: chromePort, target: tab })
    if (signal.aborted) return client.close()
    signal.addEventListener('abort', () => client.close().catch(log))

    const disconnected = new Promise((resolve, reject) => {
      client.once('disconnect', () => reject(new Error('Chrome disconnected')))
    })
    return Promise.race([render(client, signal), disconnected])
  }

  // A busy event loop can deliver a result or error before an overdue timer fires.
  let result
  try {
    result = await Promise.race([run(), deadline])
  } catch (error) {
    throw performance.now() >= expiresAt ? timeoutError : error
  } finally {
    clearTimeout(timer)
    controller.abort()
  }
  if (performance.now() >= expiresAt) throw timeoutError
  return result
}

module.exports = { withTab, TimeoutError }
