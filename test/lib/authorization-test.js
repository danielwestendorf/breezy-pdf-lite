const Authorization = require('../../lib/authorization')

module.exports = {
  beforeEach() {
    this.req  = td.object()
    this.res  = td.object()
    this.next = td.func()

    td.when(this.res.status(401)).thenReturn(this.res)
    this.authorize = Authorization({ privateToken: server.token })
  },

  validToken() {
    td.when(this.req.get('Authorization')).thenReturn(server.token)
    this.authorize(this.req, this.res, this.next)

    td.verify(this.next())
    td.verify(this.res.send('Invalid Private Token'), { times: 0 })
  },

  invalidToken() {
    td.when(this.req.get('Authorization')).thenReturn('Bearer wrong')
    this.authorize(this.req, this.res, this.next)

    td.verify(this.res.send('Invalid Private Token'))
    td.verify(this.next(), { times: 0 })
  },

  noToken() {
    const authorize = Authorization({ privateToken: 'undefined' })
    authorize(this.req, this.res, this.next)

    td.verify(this.res.send('Invalid Private Token'))
    td.verify(this.next(), { times: 0 })
  },

  blankToken() {
    td.when(this.req.get('Authorization')).thenReturn(' ')
    this.authorize(this.req, this.res, this.next)

    td.verify(this.res.send('Invalid Private Token'))
    td.verify(this.next(), { times: 0 })
  }
}
