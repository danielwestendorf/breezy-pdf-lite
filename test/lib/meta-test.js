const assert = require('assert')
const meta   = require('../../lib/meta')

const htmlString = `
  <html>
    <head>
      <meta name='breezy-pdf-foo' content='bar'/>
    </head>
    <body>
      <meta name='breezy-pdf-foo' content='foobar'/>
      <meta name='breezy-pdf-baz' content='spaz'/>
    </body>
  </html>
`.trim()

module.exports = {
  extractsMeta() {
    assert.deepStrictEqual({
      foo: 'foobar',
      baz: 'spaz'
    }, meta(htmlString))
  },

  removesSelectedContent() {
    const parsed = meta.parse(`
      <html>
        <head>
          <meta name="breezy-pdf-remove" content=".remove-me">
        </head>
        <body>
          <p class="keep-me">Keep me</p>
          <p class="remove-me">Remove me</p>
        </body>
      </html>
    `)

    assert(parsed.htmlString.includes('Keep me'))
    assert(!parsed.htmlString.includes('Remove me'))
  }
}
