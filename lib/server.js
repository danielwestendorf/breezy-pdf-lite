const express       = require('express')
const debug         = require('debug')
const Authorization = require('./authorization')
const Render        = require('./render')

module.exports = class Server {
  constructor(options) {
    this.options = options || {
      port:         process.env.PORT || 5001,
      privateToken: process.env.PRIVATE_TOKEN
    }

    this.authorize = Authorization({ privateToken: this.options.privateToken })
    this.app = express()
    this.log = debug(this.options.log || 'breezy-pdf-lite:server')
  }

  start() {
    this.log('Starting server...')

    const authenticatedApp = express()
    const unauthenticated = (_req, res, _next) => {
      res.status(200).send('OK')
    }

    this.app.use('/health', unauthenticated)

    authenticatedApp.use(this.authorize)
    authenticatedApp.post('/html', async (req, res) => {
      if (typeof req.body !== 'string') {
        return res.status(415).send('HTML must be submitted with a Content-Type header')
      }

      this.log('Attempting to render HTML')
      const renderer = new Render(req.body, {
        timeout:    this.options.renderTimeout,
        chromePort: this.options.chromePort
      })
      try {
        const pdf = await renderer.toPdf()
        res.status(201)
          .type('application/pdf')
          .attachment(renderer.filename())
          .send(pdf.toBuffer())
      } catch (error) {
        this.log(error)
        if (error instanceof Render.TimeoutError) {
          return res.status(504).send('PDF generation timed out')
        }
        res.status(500).send('Encountered an error while generating PDF. Check the server logs for more details')
      }
    })

    this.app.use(express.text({
      type:  '*/*',
      limit: '50mb'
    }))

    this.app.get('/', (req, res) => res.send('OK'))
    this.app.use('/render', authenticatedApp)

    const { port, host } = this.options
    return this.app.listen(host ? { port, host } : port, () => {
      console.log(`Listening for requests at http://localhost:${this.options.port}...`)
    })
  }
}
