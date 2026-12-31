import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawnSync } from 'node:child_process'

const local = name => fileURLToPath(new URL(name, import.meta.url))
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'archive-'))
  t.after(() => rmSync(cwd, { recursive: true, force: true }))
  const path = name => join(cwd, name)
  mkdirSync(path('src'))
  writeFileSync(path('src/README.md'), 'original')
  writeFileSync(path('src/mod.dll'), 'fixture')
  function run(args, env = {}, expected = 1) {
    const r = spawnSync(process.execPath, ['-r', local('fixtures/http.cjs'), local('../cli.mjs'), 'archive', '123', ...args], {
      cwd, env: { GITHUB_TOKEN: 'fake', ...env }, encoding: 'utf8'
    })
    assert.equal(r.status, expected, r.stderr)
    return r.stderr
  }
  return { path, run }
}

test('reject overlapping and occupied destinations before writing', t => {
  const { path, run } = fixture(t)
  for (const out of ['src', 'src/sub', '.']) run(['--source', 'src', '--out', out])
  run(['--out', 'src', '--push'])
  run(['--slug', '../escape'])
  assert.equal(readFileSync(path('src/README.md'), 'utf8'), 'original')
  assert.deepEqual(readdirSync(path('src')).sort(), ['README.md', 'mod.dll'])
  assert.deepEqual(readdirSync(path('.')), ['src'])
})

test('discard failed builds and preserve empty output', t => {
  const { path, run } = fixture(t)
  mkdirSync(path('dest'))
  const args = ['--source', 'src', '--out', 'dest', '--push']
  assert.match(run(args, { FAIL_COPY: '1' }), /synthetic copy/)
  assert.match(run(args, { BAD_IMAGE: '1' }), /预览图/)
  assert.match(run(args, { FAIL_RENAME: '1' }), /synthetic rename failure/)
  assert.deepEqual(readdirSync(path('dest')), [])
  assert.deepEqual(readdirSync(path('.')).sort(), ['dest', 'src'])
})

test('reject linked roots and skip linked children', t => {
  const { path, run } = fixture(t)
  symlinkSync(path('src'), path('alias'), 'dir')
  run(['--source', 'alias', '--out', 'dest'])
  run(['--out', 'alias/new'])
  symlinkSync(path('src/mod.dll'), path('src/link'))
  run(['--source', 'src', '--out', 'dest', '--public'], {}, 0)
  assert.deepEqual(readdirSync(path('dest')).sort(), ['README.md', 'assets', 'info.ini', 'mod.dll'])
  assert.deepEqual(readdirSync(path('.')).sort(), ['alias', 'dest', 'src'])
})

test('explicit push uses only this build and remains private by default', t => {
  const { path, run } = fixture(t)
  mkdirSync(path('dest'))
  mkdirSync(path('src/sub'))
  writeFileSync(path('src/sub/.env.local'), 'excluded')
  writeFileSync(path('src/sub/file'), 'ok')
  run(['--source', 'src', '--out', 'dest', '--push'], {}, 0)
  const requests = readFileSync(path('requests'), 'utf8').trim().split('\n').map(line => JSON.parse(line))
  assert.equal(requests.find(([method]) => method === 'POST')[2].private, true)
  const puts = requests.filter(([method]) => method === 'PUT')
  assert.deepEqual(puts.map(([, url]) => url.split('/contents/')[1]).sort(), ['README.md', 'info.ini', 'mod.dll', 'sub/file'])
  assert.notEqual(readFileSync(path('dest/README.md'), 'utf8'), 'original')
})

test('archive Chinese paths with spaces and clean up failures', t => {
  const { path, run } = fixture(t)
  mkdirSync(path('中文 源'))
  writeFileSync(path('中文 源/文件 名.txt'), '内容')
  const args = ['--source', '中文 源', '--out', '中文 输出']
  for (const env of [{ FAIL_COPY: '1' }, { BAD_IMAGE: '1' }]) {
    run(args, env)
    assert.deepEqual(readdirSync(path('.')).sort(), ['src', '中文 源'])
  }
  run(args, {}, 0)
  assert.equal(readFileSync(path('中文 输出/文件 名.txt'), 'utf8'), '内容')
})

if (process.platform === 'win32') {
  test('Windows case aliases cannot overlap the source or replace an archive', t => {
    const { path, run } = fixture(t)
    assert.equal(readFileSync(path('SRC/MOD.DLL'), 'utf8'), 'fixture')
    for (const out of ['SRC', 'SrC/子 目录']) {
      assert.match(run(['--source', 'src', '--out', out]), /互相包含/)
    }
    assert.match(run(['--out', 'SRC']), /非空/)
    assert.deepEqual(readdirSync(path('src')).sort(), ['README.md', 'mod.dll'])
    assert.equal(readFileSync(path('src/README.md'), 'utf8'), 'original')
  })

  test('Windows junctions are rejected in roots and skipped inside source', t => {
    const { path, run } = fixture(t)
    mkdirSync(path('外部 目录'))
    writeFileSync(path('外部 目录/marker'), 'original')
    symlinkSync(path('外部 目录'), path('src/alias'), 'junction')
    assert.match(run(['--source', 'src/alias', '--out', 'dest']), /符号链接/)
    assert.match(run(['--out', 'src/alias/new']), /符号链接/)
    run(['--source', 'src', '--out', 'dest'], {}, 0)
    assert.deepEqual(readdirSync(path('dest')).sort(), ['README.md', 'assets', 'info.ini', 'mod.dll'])
    assert.deepEqual(readdirSync(path('外部 目录')), ['marker'])
  })
}

test('generated paths are checked before preview, copy or output creation', t => {
  const { path, run } = fixture(t)
  for (const [i, name] of ['readme.MD', 'INFO.ini', 'README.md/', 'info.ini/', 'assets', 'Assets/', 'assets/Workshop-123.png', 'assets/workshop-123.png/'].entries()) {
    const src = 'case' + i
    mkdirSync(path(src))
    if (name.endsWith('/')) mkdirSync(path(join(src, name)), { recursive: true })
    else {
      if (name.includes('/')) mkdirSync(path(join(src, 'assets')))
      writeFileSync(path(join(src, name)), 'original')
    }
    assert.match(run(['--source', src, '--out', 'new/out'], { BAD_IMAGE: '1', FAIL_COPY: '1' }), /路径冲突/, name)
    if (!name.endsWith('/')) assert.equal(readFileSync(path(join(src, name)), 'utf8'), 'original')
    assert.ok(!readdirSync(path('.')).includes('new'))
  }
})

test('exact generated files keep precedence and assets can contain other files', t => {
  const { path, run } = fixture(t)
  writeFileSync(path('src/info.ini'), 'original')
  mkdirSync(path('src/assets'))
  writeFileSync(path('src/assets/extra'), 'other')
  run(['--source', 'src', '--out', 'dest'], {}, 0)
  for (const name of ['README.md', 'info.ini']) {
    assert.equal(readFileSync(path('src/' + name), 'utf8'), 'original')
    assert.notEqual(readFileSync(path('dest/' + name), 'utf8'), 'original')
  }
  assert.equal(readFileSync(path('dest/assets/extra'), 'utf8'), 'other')
})

if (process.platform === 'linux') {
  test('reject nonportable siblings and Windows device names on Linux', t => {
    const { path, run } = fixture(t)
    const cases = [['a', 'A'], ['Dir/', 'dir'], ['子/É', '子/e\u0301'], ['Ω/', 'ω/'], ['aux.txt'], ['LPT1.dll'], ['con/'], ['bad?name']]
    mkdirSync(path('dest'))
    for (const [i, names] of cases.entries()) {
      const src = 'case' + i
      mkdirSync(path(src + '/子'), { recursive: true })
      for (const name of names) {
        const file = path(join(src, name))
        if (name.endsWith('/')) mkdirSync(file)
        else writeFileSync(file, 'fixture')
      }
      assert.match(run(['--source', src, '--out', 'dest'], { FAIL_COPY: '1' }), /路径冲突|不安全的文件名/, names.join(','))
      assert.deepEqual(readdirSync(path('dest')), [])
    }
  })
}

function plan(path, args, expected = 0) {
  const r = spawnSync(process.execPath, ['-r', local('fixtures/readonly.cjs'), local('../cli.mjs'), 'plan-source', ...args], {
    cwd: path('.'), env: {}, encoding: 'utf8'
  })
  assert.equal(r.status, expected, r.stderr)
  const output = r.stdout + r.stderr
  assert.ok(!output.includes(path('.')))
  assert.doesNotMatch(output, /DO_NOT_PRINT/)
  return output
}

test('plan-source is offline, read-only and agrees with archive selection', t => {
  const { path, run } = fixture(t)
  mkdirSync(path('src/中文 目录'))
  mkdirSync(path('src/obj'))
  for (const entry of ['中文 目录/config.json', 'info.ini', '.env.local', 'obj/hidden']) {
    writeFileSync(path('src/' + entry), 'DO_NOT_PRINT')
  }
  symlinkSync(path('src/mod.dll'), path('src/link'))
  const output = plan(path, [path('src')])
  assert.match(output, /包括 "中文 目录\/config.json".*敏感/)
  assert.match(output, /包括 "mod.dll"/)
  assert.match(output, /跳过 "README.md" 使用工具生成版/)
  assert.match(output, /跳过 "info.ini" 使用工具生成版/)
  assert.match(output, /跳过 ".env.local" 过滤规则/)
  assert.match(output, /跳过 "link" 符号链接/)
  assert.match(output, /计划复制 2 个文件，跳过 5 项/)
  assert.doesNotMatch(output, /hidden/)
  assert.deepEqual(readdirSync(path('.')), ['src'])
  run(['--source', 'src', '--out', 'dest'], {}, 0)
  assert.deepEqual(readdirSync(path('dest')).sort(), ['README.md', 'assets', 'info.ini', 'mod.dll', '中文 目录'])
  assert.deepEqual(readdirSync(path('dest/中文 目录')), ['config.json'])
})

test('plan-source rejects conflicts and unsafe options without disclosing roots', t => {
  const { path } = fixture(t)
  plan(path, [path('missing')], 1)
  symlinkSync(path('src'), path('alias'), 'dir')
  plan(path, [path('alias')], 1)
  plan(path, ['src', '--push'], 1)
  plan(path, ['src', '--out', 'dest'], 1)
  writeFileSync(path('src/INFO.INI'), 'DO_NOT_PRINT')
  assert.match(plan(path, ['src'], 1), /路径冲突/)
  if (process.platform === 'linux') {
    mkdirSync(path('other'))
    writeFileSync(path('other/CON.txt'), 'DO_NOT_PRINT')
    assert.match(plan(path, ['other'], 1), /不安全的文件名/)
  }
})
