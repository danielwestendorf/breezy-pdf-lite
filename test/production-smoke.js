const assert = require('assert')
require('../lib/server')
const Render = require('../lib/render')

const filename = new Render('').filename()
assert.match(filename, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$/)
