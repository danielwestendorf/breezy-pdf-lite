const assert = require('assert')
let Render

let htmlString = `
  <html>
    <head>
      <meta name='breezy-pdf-filename' content='fancyfilename'/>
      <meta name='breezy-pdf-width' content='10'/>
    </head>
    <body>
      <meta name='breezy-pdf-callback' content='ready'/>
      <meta name='breezy-pdf-timeout' content='3000'/>
    </body>
  </html>
`.trim()

module.exports = {
  beforeEach() {
    this.chrome = td.replace('../../lib/pdf/chrome')

    Render = require('../../lib/render')
  },

  metadata() {
    assert.equal('10', new Render(htmlString).meta().width)
    assert.equal('ready', new Render(htmlString).meta().callback)
  },

  removesContentBeforeRendering() {
    const render = new Render(`
      <meta name="breezy-pdf-remove" content=".remove-me">
      <p class="keep-me">Keep me</p>
      <p class="remove-me">Remove me</p>
    `)

    render.meta()

    assert(render.htmlString.includes('Keep me'))
    assert(!render.htmlString.includes('Remove me'))
  },

  preservesUrlInputs() {
    const html = 'data:text/html,<p>Hello</p>'
    const render = new Render(html)

    render.meta()

    assert.equal(html, render.htmlString)
  },

  printOptions() {
    assert.equal(10, new Render(htmlString).printOptions().paperWidth)
  },

  toPdf() {
    td.when(this.chrome.withTab({ timeout: 100 }, td.matchers.isA(Function))).thenReturn(true)
    assert.equal(true, new Render(htmlString, { timeout: 100 }).toPdf())
  },

  filename: {
    specified() {
      assert.equal('fancyfilename.pdf', new Render(htmlString).filename())
    },

    notSpecified() {
      assert(new Render('').filename().match(/\.pdf$/))
    },

    alreadyHasExtension() {
      htmlString = `
        <html>
          <head>
            <meta name='breezy-pdf-filename' content='fancyfilename.pdf'/>
          </head>
          <body>
          </body>
        </html>
      `.trim()

      assert.equal('fancyfilename.pdf', new Render(htmlString).filename())
    },

    preservesPeriods() {
      htmlString = `
        <meta name='breezy-pdf-filename' content='report.v2.pdf'/>
      `.trim()

      assert.equal('report.v2.pdf', new Render(htmlString).filename())
    }
  }
}
