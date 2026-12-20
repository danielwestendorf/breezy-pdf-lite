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
  },

  extractsMetaFromHeadAndBodyWithMixedCaseNames() {
    assert.deepStrictEqual({
      displayHeader:   'true',
      marginTop:       '12mm',
      printBackground: 'true'
    }, meta(`
      <head>
        <meta name="breezy-pdf-displayHeader" content="true">
        <meta name="breezy-pdf-marginTop" content="12mm">
      </head>
      <body>
        <meta name="breezy-pdf-printBackground" content="true">
      </body>
    `))
  },

  usesTheLastValueForDuplicateNames() {
    assert.deepStrictEqual({
      title: 'last value'
    }, meta(`
      <meta name="breezy-pdf-title" content="first value">
      <meta name="breezy-pdf-title" content="last value">
    `))
  },

  preservesEscapedTemplates() {
    assert.deepStrictEqual({
      headerTemplate: '<span class="pageNumber"></span>',
      footerTemplate: '<span class="date"></span>'
    }, meta(`
      <meta name="breezy-pdf-headerTemplate"
        content="&lt;span class=&quot;pageNumber&quot;&gt;&lt;/span&gt;">
      <meta name="breezy-pdf-footerTemplate"
        content="&lt;span class=&quot;date&quot;&gt;&lt;/span&gt;">
    `))
  },

  ignoresPageScriptsAndExternalResources() {
    assert.deepStrictEqual({
      safe: 'yes'
    }, meta(`
      <script>throw new Error('page scripts must not run')</script>
      <img src="https://example.invalid/should-not-load.png">
      <meta name="breezy-pdf-safe" content="yes">
    `))
  },

  handlesMalformedHtml() {
    assert.deepStrictEqual(meta('<meta name=breezy-pdf-title content="unfinished'), {})
  }
}
