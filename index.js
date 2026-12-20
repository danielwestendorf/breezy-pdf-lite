const ChromeLauncher = require('chrome-launcher')
const Server         = require('./lib/server')

const webServer = new Server()

console.log('Starting Google Chrome')

const chromeOptions = {
  chromeFlags: ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--no-sandbox', '--hide-scrollbars'],
  port:        9222,
  startingUrl: (process.env.STARTING_URL || 'about:blank')
}

if (process.env.CHROME_PATH) {
  chromeOptions.chromePath = process.env.CHROME_PATH
}

ChromeLauncher.launch(chromeOptions).then((chrome) => {
  console.log(`Chrome debugging port running on ${chrome.port}`)

  if (chrome.process) {
    chrome.process.on('close', (code) => {
      console.error(`Chrome process closed with code ${code}`)
      process.exit(code)
    })
  }

  webServer.start()
}).catch((error) => {
  console.error(error)
  console.error('Exiting')

  process.exit(1)
})
