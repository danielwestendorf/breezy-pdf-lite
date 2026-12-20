/*
 * Run with an installed Chrome, for example:
 *
 *   node evaluation/puppeteer-core-evaluation.js
 *
 * Set BREEZY_CHROME_PATH to select a browser executable or
 * BREEZY_BROWSER_URL to connect to an already-running Chrome debugging URL.
 */
/* global MutationObserver */
const assert = require('assert')
const fs = require('fs')
const path = require('path')
const puppeteer = require('puppeteer-core')
const pdfParse = require('pdf-parse')
const CDP = require('chrome-remote-interface')
const Render = require('../lib/render')

const outputDir = path.join(__dirname, 'artifacts')

function findChromePath () {
  const candidates = [
    process.env.BREEZY_CHROME_PATH,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser'
  ].filter(Boolean)
  const pathCandidates = (process.env.PATH || '').split(path.delimiter).flatMap(directory => [
    path.join(directory, 'google-chrome'),
    path.join(directory, 'google-chrome-stable'),
    path.join(directory, 'chrome'),
    path.join(directory, 'chromium'),
    path.join(directory, 'chromium-browser')
  ])
  return [...candidates, ...pathCandidates].find(candidate => fs.existsSync(candidate))
}

function timeoutPromise (promise, timeout) {
  let timer
  const deadline = new Promise((resolve, reject) => {
    timer = setTimeout(() => reject(new Error(`Timed out after ${timeout}ms`)), timeout)
  })
  return Promise.race([promise, deadline]).finally(() => clearTimeout(timer))
}

async function openBrowser (chromePath) {
  const browserURL = process.env.BREEZY_BROWSER_URL || 'http://127.0.0.1:9222'
  try {
    return { browser: await puppeteer.connect({ browserURL }), owned: false, mode: 'reused' }
  } catch (error) {
    if (process.env.BREEZY_BROWSER_URL || !chromePath) throw error
  }

  return {
    browser: await puppeteer.launch({
      executablePath: chromePath,
      headless:       'new',
      args:           ['--no-sandbox', '--disable-dev-shm-usage', '--remote-debugging-port=0', `--user-data-dir=/private/tmp/breezy-pdf-puppeteer-${process.pid}`]
    }),
    owned: true,
    mode:  'launched'
  }
}

async function verifyOwnership (browser, owned) {
  const endpoint = browser.wsEndpoint()
  const reusedClient = await puppeteer.connect({ browserWSEndpoint: endpoint })
  reusedClient.disconnect()
  assert(browser.isConnected(), 'Disconnecting a reused client disconnected the browser')
  if (owned) return { reusedClientDisconnected: true }

  browser.disconnect()
  const externalProbe = await puppeteer.connect({ browserWSEndpoint: endpoint })
  externalProbe.disconnect()
  return { externalBrowserPreserved: true, reusedClientDisconnected: true }
}

function configureCurrentRenderer (browser) {
  const port = Number(new URL(browser.wsEndpoint()).port)
  const newTab = CDP.New
  const closeTab = CDP.Close
  CDP.New = (options = {}) => newTab(Object.assign({}, options, { port }))
  CDP.Close = (options = {}) => closeTab(Object.assign({}, options, { port }))
}

async function installTrigger (page, trigger) {
  await page.evaluateOnNewDocument(trigger => {
    const finish = () => { window.__breezyPuppeteerReady = true }
    if (trigger.type === 'callback') window[trigger.name] = finish
    if (trigger.type === 'event') {
      const target = trigger.selector ? () => document.querySelector(trigger.selector) : () => document
      const listen = () => {
        const element = target()
        if (element) element.addEventListener(trigger.name, finish, { once: true })
      }
      if (trigger.selector && document.readyState === 'loading') document.addEventListener('DOMContentLoaded', listen)
      else listen()
    }
    if (trigger.type === 'element') {
      const observe = () => {
        if (document.querySelector(trigger.selector)) return finish()
        new MutationObserver(() => {
          if (document.querySelector(trigger.selector)) finish()
        }).observe(document.documentElement, { childList: true, subtree: true })
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observe)
      else observe()
    }
    if (trigger.type === 'variable') {
      const observe = () => {
        const check = () => window[trigger.name] ? finish() : setTimeout(check, 10)
        check()
      }
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', observe)
      else observe()
    }
  }, trigger)
}

async function waitForTrigger (page, trigger) {
  if (trigger.type === 'timer') return new Promise(resolve => setTimeout(resolve, trigger.timeout || 5000))
  await timeoutPromise(page.waitForFunction(() => window.__breezyPuppeteerReady === true), trigger.timeout || 5000)
}

async function render (browser, html, options, trigger) {
  let page
  let deadlineTimer
  const deadlineError = new Error(`Render deadline exceeded after ${options.deadlineMs}ms`)
  const deadline = options.deadlineMs && new Promise((resolve, reject) => {
    deadlineTimer = setTimeout(async () => {
      options.deadlineState.triggered = true
      if (page) {
        await page.close().catch(() => {})
        options.deadlineState.pageClosed = page.isClosed()
      }
      reject(deadlineError)
    }, options.deadlineMs)
    return resolve
  })
  const work = (async () => {
    page = await browser.newPage()
    if (options.deadlineState && options.deadlineState.triggered) {
      await page.close()
      options.deadlineState.pageClosed = true
      throw deadlineError
    }
    const started = Date.now()
    const memoryBefore = process.memoryUsage().rss
    try {
      await installTrigger(page, trigger)
      // A data URL gives evaluateOnNewDocument the same early-injection point
      // that a production navigation uses; this catches immediate callback
      // invocations before the document's load event.
      await page.goto(`data:text/html,${encodeURIComponent(html)}`, { waitUntil: 'load' })
      await waitForTrigger(page, trigger)
      const pdf = await page.pdf({
        preferCSSPageSize: options.cssPageSize,
        width:             `${options.width}in`,
        height:            `${options.height}in`,
        margin:            {
          top:    `${options.marginTop}in`,
          right:  `${options.marginRight}in`,
          bottom: `${options.marginBottom}in`,
          left:   `${options.marginLeft}in`
        },
        landscape:           options.landscape,
        scale:               options.scale,
        printBackground:     options.displayBackground,
        pageRanges:          options.pageRanges,
        headerTemplate:      options.headerTemplate,
        footerTemplate:      options.footerTemplate,
        displayHeaderFooter: options.headerTemplate !== undefined || options.footerTemplate !== undefined
      })
      const parsed = await pdfParse(pdf)
      const mediaBoxes = [...pdf.toString('latin1').matchAll(/\/MediaBox\s*\[([^\]]+)\]/g)].map(match => match[1].trim())
      return {
        bytes:             pdf.length,
        elapsedMs:         Date.now() - started,
        nodeRssDeltaBytes: process.memoryUsage().rss - memoryBefore,
        text:              parsed.text,
        mediaBoxes
      }
    } finally {
      if (!page.isClosed()) await page.close()
      if (options.deadlineState) options.deadlineState.pageClosed = page.isClosed()
    }
  })()
  try {
    return await (deadline ? Promise.race([work, deadline]) : work)
  } finally {
    clearTimeout(deadlineTimer)
    work.catch(() => {})
  }
}

async function main () {
  const chromePath = findChromePath()
  fs.mkdirSync(outputDir, { recursive: true })
  const { browser, owned, mode } = await openBrowser(chromePath)
  configureCurrentRenderer(browser)
  const html = `<!doctype html><html><head><title>Puppeteer evaluation</title>
    <meta name="breezy-pdf-timer" content="25">
    <meta name="breezy-pdf-cssPageSize" content="true">
    <meta name="breezy-pdf-displayBackground" content="true">
    <meta name="breezy-pdf-width" content="8.5">
    <meta name="breezy-pdf-height" content="11">
    <meta name="breezy-pdf-marginTop" content="0.4">
    <meta name="breezy-pdf-marginRight" content="0.4">
    <meta name="breezy-pdf-marginBottom" content="0.4">
    <meta name="breezy-pdf-marginLeft" content="0.4">
    <meta name="breezy-pdf-landscape" content="false">
    <meta name="breezy-pdf-scale" content="1">
    <meta name="breezy-pdf-pageRanges" content="1">
    <meta name="breezy-pdf-headerTemplate" content="&lt;div&gt;Header&lt;/div&gt;">
    <meta name="breezy-pdf-footerTemplate" content="&lt;div&gt;Footer&lt;/div&gt;">
    <style>@page { size: 6in 9in; margin: 0.4in } body { background: #eef; } #content { background: rgb(238, 238, 255); width: 100%; height: 8in; }</style>
    </head><body><main id="content">Puppeteer evaluation</main></body></html>`
  const results = { browser: mode, triggers: {}, comparison: null, concurrency: null, deadline: null }

  try {
    const triggers = {
      callback:      { type: 'callback', name: 'ready', timeout: 1000 },
      documentEvent: { type: 'event', name: 'ready', timeout: 1000 },
      nestedElement: { type: 'element', selector: '#content .ready', timeout: 1000 },
      variable:      { type: 'variable', name: 'ready', timeout: 1000 },
      timer:         { type: 'timer', timeout: 25 }
    }
    const fixtures = {
      callback:      html.replace('</main>', '<script>window.ready()</script></main>'),
      documentEvent: html.replace('</main>', '<script>setTimeout(() => document.dispatchEvent(new Event("ready")), 25)</script></main>'),
      nestedElement: html.replace('</main>', '<script>setTimeout(() => { document.querySelector("main").innerHTML = "<span class=ready>done</span>" }, 25)</script></main>'),
      variable:      html.replace('</main>', '<script>window.ready = true</script></main>'),
      timer:         html
    }
    const expectedMarkers = {
      callback:      'Puppeteer evaluation',
      documentEvent: 'Puppeteer evaluation',
      nestedElement: 'done',
      variable:      'Puppeteer evaluation',
      timer:         'Puppeteer evaluation'
    }
    for (const name of Object.keys(triggers)) {
      console.log(`Running ${name}`)
      results.triggers[name] = await render(browser, fixtures[name], {
        cssPageSize:       true,
        width:             8.5,
        height:            11,
        marginTop:         0.4,
        marginRight:       0.4,
        marginBottom:      0.4,
        marginLeft:        0.4,
        landscape:         false,
        scale:             1,
        displayBackground: true,
        pageRanges:        '1',
        headerTemplate:    '<div>Header</div>',
        footerTemplate:    '<div>Footer</div>'
      }, triggers[name])
      assert(results.triggers[name].text.includes(expectedMarkers[name]), `Trigger PDF ${name} lost its marker`)
    }
    assert.deepStrictEqual(results.triggers.timer.mediaBoxes, ['0 0 432 648'], 'CSS page size was not preferred')
    const optionHtml = html.replace(/<style>[\s\S]*?<\/style>/, '<style>body { background: #eef; } #content { background: rgb(238, 238, 255); width: 100%; height: 8in; }</style>')
    const portrait = await render(browser, optionHtml, {
      cssPageSize:       false,
      width:             8.5,
      height:            11,
      marginTop:         0.4,
      marginRight:       0.4,
      marginBottom:      0.4,
      marginLeft:        0.4,
      landscape:         false,
      scale:             1,
      displayBackground: true,
      pageRanges:        '1',
      headerTemplate:    '<div>Header</div>',
      footerTemplate:    '<div>Footer</div>'
    }, triggers.timer)
    const landscape = await render(browser, optionHtml, {
      cssPageSize:       false,
      width:             8.5,
      height:            11,
      marginTop:         0.4,
      marginRight:       0.4,
      marginBottom:      0.4,
      marginLeft:        0.4,
      landscape:         true,
      scale:             1,
      displayBackground: true,
      pageRanges:        '1',
      headerTemplate:    '<div>Header</div>',
      footerTemplate:    '<div>Footer</div>'
    }, triggers.timer)
    assert.notDeepStrictEqual(landscape.mediaBoxes, portrait.mediaBoxes, 'Landscape did not change the PDF media box')
    const scaled = await render(browser, optionHtml, {
      cssPageSize:       false,
      width:             8.5,
      height:            11,
      marginTop:         0.4,
      marginRight:       0.4,
      marginBottom:      0.4,
      marginLeft:        0.4,
      landscape:         false,
      scale:             0.5,
      displayBackground: true,
      pageRanges:        '1',
      headerTemplate:    '<div>Header</div>',
      footerTemplate:    '<div>Footer</div>'
    }, triggers.timer)
    assert.notStrictEqual(scaled.bytes, portrait.bytes, 'Scale did not change the PDF output')
    assert(portrait.text.includes('Header') && portrait.text.includes('Footer'), 'Header/footer output was not rendered')
    const noBackground = await render(browser, optionHtml, {
      cssPageSize:       false,
      width:             8.5,
      height:            11,
      marginTop:         0.4,
      marginRight:       0.4,
      marginBottom:      0.4,
      marginLeft:        0.4,
      landscape:         false,
      scale:             1,
      displayBackground: false,
      pageRanges:        '1',
      headerTemplate:    '<div>Header</div>',
      footerTemplate:    '<div>Footer</div>'
    }, triggers.timer)
    assert.notStrictEqual(noBackground.bytes, portrait.bytes, 'Background option did not change the PDF output')
    const wideMargin = await render(browser, optionHtml, {
      cssPageSize:       false,
      width:             8.5,
      height:            11,
      marginTop:         1,
      marginRight:       1,
      marginBottom:      1,
      marginLeft:        1,
      landscape:         false,
      scale:             1,
      displayBackground: true,
      pageRanges:        '1',
      headerTemplate:    '<div>Header</div>',
      footerTemplate:    '<div>Footer</div>'
    }, triggers.timer)
    assert.notStrictEqual(wideMargin.bytes, portrait.bytes, 'Margins did not change the PDF output')
    const secondPage = await render(browser, optionHtml.replace('</main>', '<div style="page-break-before: always">Second page</div></main>'), {
      cssPageSize:       false,
      width:             8.5,
      height:            11,
      marginTop:         0.4,
      marginRight:       0.4,
      marginBottom:      0.4,
      marginLeft:        0.4,
      landscape:         false,
      scale:             1,
      displayBackground: true,
      pageRanges:        '2',
      headerTemplate:    '<div>Header</div>',
      footerTemplate:    '<div>Footer</div>'
    }, triggers.timer)
    assert(secondPage.text.includes('Second page'), 'Page range did not select the second page')
    assert(!secondPage.text.includes('Puppeteer evaluation'), 'Page range retained the first page')
    results.printOptions = { portrait, landscape, scaled, noBackground, wideMargin, secondPage }

    const currentStarted = Date.now()
    const currentMemoryBefore = process.memoryUsage().rss
    const currentPdf = await new Render(html, { timeout: 5000 }).toPdf()
    results.comparison = {
      fixture:         'timer/default metadata',
      currentRenderer: {
        bytes:             currentPdf.toBuffer().length,
        elapsedMs:         Date.now() - currentStarted,
        nodeRssDeltaBytes: process.memoryUsage().rss - currentMemoryBefore
      },
      puppeteerCore: results.triggers.timer
    }

    const jobs = Array.from({ length: 3 }, (_, index) => render(
      browser,
      html.replace(/Puppeteer evaluation/g, `Concurrent ${index}`),
      { cssPageSize: false, width: 8.5, height: 11, marginTop: 0.4, marginRight: 0.4, marginBottom: 0.4, marginLeft: 0.4, landscape: false, scale: 1, displayBackground: false, pageRanges: '', marker: `Concurrent ${index}` },
      { type: 'timer', timeout: 10 }
    ))
    results.concurrency = await Promise.all(jobs)
    results.concurrency.forEach((result, index) => {
      assert(result.text.includes(`Concurrent ${index}`), `Concurrent PDF ${index} lost its marker`)
    })

    const deadlineState = { triggered: false, pageClosed: false }
    let deadlineError
    try {
      await render(browser, html, {
        cssPageSize:       false,
        width:             8.5,
        height:            11,
        marginTop:         0.4,
        marginRight:       0.4,
        marginBottom:      0.4,
        marginLeft:        0.4,
        landscape:         false,
        scale:             1,
        displayBackground: false,
        pageRanges:        '',
        deadlineMs:        50,
        deadlineState
      }, { type: 'timer', timeout: 250 })
    } catch (error) {
      deadlineError = error
    }
    assert(deadlineError, 'Deadline render unexpectedly completed')
    assert(deadlineState.triggered, 'Deadline timer did not fire')
    assert(deadlineState.pageClosed, 'Deadline did not close the page')
    assert(/Render deadline exceeded|Session closed|Target closed/.test(deadlineError.message), 'Deadline did not interrupt the render session')
    results.deadline = { timedOut: true, pageClosed: true, error: deadlineError.message }
    results.ownership = await verifyOwnership(browser, owned)
    if (owned) {
      await browser.close()
      assert(!browser.isConnected(), 'Owned browser did not close')
      results.ownership.launchedBrowserClosedByScript = true
    }
    fs.writeFileSync(path.join(outputDir, 'puppeteer-core-results.json'), `${JSON.stringify(results, null, 2)}\n`)
    console.log(JSON.stringify(results, null, 2))
  } finally {
    if (owned && browser.isConnected()) await browser.close()
  }
}

main().catch(error => {
  console.error(error.stack)
  process.exitCode = 1
})
