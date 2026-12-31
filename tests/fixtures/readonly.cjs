const fs = require('node:fs')
const { syncBuiltinESMExports } = require('node:module')
const forbidden = () => process.exit(91)
global.fetch = forbidden
for (const key of ['mkdir', 'mkdtemp', 'writeFile', 'copyFile', 'rename', 'rm', 'rmdir', 'open']) {
  fs.promises[key] = forbidden
}
const read = fs.promises.readFile
fs.promises.readFile = (path, ...args) => {
  if (String(path).startsWith(process.cwd())) forbidden()
  return read(path, ...args)
}
syncBuiltinESMExports()
