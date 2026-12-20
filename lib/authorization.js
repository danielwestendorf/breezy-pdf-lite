const log = require('debug')('breezy-pdf-lite:authorization')

module.exports = ({ privateToken }) => {
  if (typeof privateToken !== 'string' || !privateToken.trim()) {
    throw new Error('PRIVATE_TOKEN must be set to a non-blank secret')
  }

  return (req, res, next) => {
    log('Validating Private Token...')
    const authHeader = req.get('Authorization')

    if (!authHeader || authHeader.replace(/^Bearer /i, '') !== privateToken) {
      log('Invalid Private Token')

      res.status(401).send('Invalid Private Token')
    } else {
      log('Valid Private Token')
      next()
    }
  }
}
