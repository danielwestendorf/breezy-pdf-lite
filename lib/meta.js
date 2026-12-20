const { JSDOM } = require('jsdom')

function parse(htmlString) {
  const meta = {}
  const dom  = new JSDOM(htmlString)

  const metaTags = dom.window.document.querySelectorAll('meta[name^="breezy-pdf-"]')

  for (var i = 0; i < metaTags.length; i++) {
    const tag = metaTags[i]
    const name = tag.name.replace(/^breezy-pdf-/, '')

    meta[name] = tag.content
  }

  const removeTags = dom.window.document.querySelectorAll('meta[name="breezy-pdf-remove"]')
  for (var k = 0; k < removeTags.length; k++) {
    const elements = dom.window.document.querySelectorAll(removeTags[k].content)

    for (var l = 0; l < elements.length; l++) {
      elements[l].remove()
    }
  }

  return {
    metadata:   meta,
    htmlString: /^(https?|file|data):/i.test(htmlString) ? htmlString : dom.serialize()
  }
}

module.exports = htmlString => parse(htmlString).metadata
module.exports.parse = parse
