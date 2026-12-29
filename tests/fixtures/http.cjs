const fs = require('node:fs')
const { syncBuiltinESMExports } = require('node:module')
if (process.env.FAIL_COPY) {
  fs.promises.copyFile = async () => { throw Error('synthetic copy failure') }
  syncBuiltinESMExports()
}
global.fetch = async (url, options = {}) => {
  if (url.startsWith('https://steamcommunity.com/')) {
    return new Response(process.env.BAD_IMAGE ? '<img id="previewImage" src="https://fake.invalid/x.png">' : '<div class="workshopItemTitle">Test</div>')
  }
  if (url === 'https://fake.invalid/x.png') return new Response('broken')
  if (!url.startsWith('https://api.github.com/')) throw Error('unexpected request')
  fs.appendFileSync('requests', JSON.stringify([options.method || 'GET', decodeURIComponent(url), JSON.parse(options.body || '{}')]) + '\n')
  return Response.json({ login: 'fixture', private: true })
}
if (process.env.FAIL_RENAME) {
  fs.promises.rename = async () => { throw Error('synthetic rename failure') }
  syncBuiltinESMExports()
}
