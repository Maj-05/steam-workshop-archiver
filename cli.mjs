#!/usr/bin/env node
/**
 * Steam 工坊自动归档工具 CLI
 *
 * 用法：
 *   node cli.mjs info <url或ID>              只抓取并打印元数据，不写文件
 *   node cli.mjs archive <url或ID> [选项]    归档到本地目录
 *
 * 选项：
 *   --out <dir>        输出目录（默认 ./out/<slug>）
 *   --slug <name>      指定仓库/目录名
 *   --state <state>    source|partial|binary|archive|unknown
 *   --note <text>      写入 README 的说明
 *   --source <dir>     把该目录的文件一并复制到输出（源码/DLL）
 *   --push             归档后推送到 GitHub（需 GITHUB_TOKEN）
 *   --json             以 JSON 输出元数据
 */

import { mkdir, writeFile, copyFile, readFile, readdir, lstat, mkdtemp, rename, rm, rmdir, constants } from 'node:fs/promises'
import { join, resolve, dirname, sep } from 'node:path'
import { fetchWorkshop, downloadPreview } from './lib/fetch.mjs'
import { renderReadme, renderInfoIni, suggestSlug } from './lib/render.mjs'
import { ensureRepo, putFile, currentUser } from './lib/github.mjs'

const [, , cmd, ...rest] = process.argv

function arg(name, fallback = null) {
  const i = rest.indexOf(name)
  if (i < 0) return fallback
  if (!rest[i + 1] || rest[i + 1].startsWith('--')) throw new Error(name + ' 缺少参数')
  return rest[i + 1]
}
function has(name) { return rest.includes(name) }

function usage() {
  console.log(`Steam Workshop Archiver

  node cli.mjs info <URL|ID>              抓取元数据并打印
  node cli.mjs archive <URL|ID> [选项]    归档到本地

选项:
  --out <dir>      输出目录
  --slug <name>    仓库/目录名
  --state <state>  source|partial|binary|archive|unknown
  --note <text>    README 里的说明
  --source <dir>   复制额外文件（源码/DLL）到输出
  --public         创建公开仓库或允许上传到已有公开仓库；默认私有
  --push           推送到 GitHub（需设置 GITHUB_TOKEN）
  --json           JSON 格式输出`)
}

const excluded = /^(?:\.git|\.svn|\.hg|\.ssh|\.aws|\.npmrc|\.pypirc|\.netrc|\.env(?:\..*)?|node_modules|obj|id_(?:rsa|ed25519).*|.*\.(?:pem|p12|pfx|key))$/i

async function checkDirectory(dir, allowMissing = false) {
  const parent = dirname(dir)
  if (parent !== dir) await checkDirectory(parent, allowMissing)
  try {
    if (!(await lstat(dir)).isDirectory()) throw new Error('不能使用符号链接或非目录：' + dir)
  } catch (err) {
    if (!allowMissing || err.code !== 'ENOENT') throw err
  }
}

async function checkOutput(out) {
  await checkDirectory(out, true)
  try {
    if ((await readdir(out)).length) throw new Error('输出目录非空，请选择新目录：' + out)
    return true
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
    return false
  }
}

async function publishArchive(stage, out) {
  const exists = await checkOutput(out)
  if (!exists || process.platform !== 'win32') return rename(stage, out)

  // Windows 不能用 rename 替换空目录。非递归 rmdir 在目录出现内容时会拒绝删除。
  await rmdir(out)
  try {
    await rename(stage, out)
  } catch (err) {
    try {
      await mkdir(out)
    } catch (restoreError) {
      if (restoreError.code !== 'EEXIST') throw restoreError
    }
    throw err
  }
}

function contains(parent, child) {
  return join(child, sep).toLowerCase().startsWith(join(parent, sep).toLowerCase())
}

const deviceName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i
const portableKey = name => name.normalize('NFC').toUpperCase().toLowerCase().normalize('NFC')

async function collectFiles(dir, preview, prefix = '') {
  // 每层独立检查文件和目录，预留工具生成的路径。
  const names = new Map()
  if (!prefix) {
    for (const name of ['README.md', 'info.ini', 'assets']) names.set(portableKey(name), name)
  } else if (prefix === 'assets' && preview) {
    names.set(portableKey(preview), preview)
  }
  const out = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name
    if (excluded.test(e.name) || e.isSymbolicLink()) continue
    if (/[\\:<>"|?*\x00-\x1f]|[. ]$/.test(e.name) || deviceName.test(e.name)) {
      throw new Error('不安全的文件名：' + rel)
    }
    const key = portableKey(e.name)
    const existing = names.get(key)
    if (existing) {
      const sameType = rel === 'assets' ? e.isDirectory() : e.isFile()
      if (existing !== e.name || !sameType) {
        throw new Error('归档路径冲突：' + rel + ' 与 ' + existing)
      }
    }
    names.set(key, e.name)
    if (e.isDirectory()) out.push(...await collectFiles(join(dir, e.name), preview, rel))
    else if (e.isFile()) out.push({ rel, abs: join(dir, e.name) })
  }
  return out
}

async function main() {
  if (!cmd || cmd === '-h' || cmd === '--help') { usage(); return }

  const input = rest.find(x => !x.startsWith('--')) || rest[0]
  if (!input) { usage(); process.exitCode = 1; return }

  if (cmd === 'info') {
    const meta = await fetchWorkshop(input)
    if (has('--json')) console.log(JSON.stringify(meta, null, 2))
    else {
      console.log(`ID          : ${meta.id}`)
      console.log(`标题        : ${meta.title}`)
      console.log(`游戏 AppID  : ${meta.appId || '-'}`)
      console.log(`作者        : ${meta.author || '-'}`)
      console.log(`预览图      : ${meta.previewImage || '-'}`)
      console.log(`描述        : ${meta.description.slice(0, 300) || '-'}`)
    }
    return
  }

  if (cmd !== 'archive') { usage(); process.exitCode = 1; return }

  const meta = await fetchWorkshop(input)
  const slug = arg('--slug') || suggestSlug(meta.title, meta.id)
  const state = arg('--state', 'unknown')
  const note = arg('--note', '')
  if (!/^[a-z0-9_.-]+$/i.test(slug) || slug.endsWith('.')) throw new Error('无效的 --slug')
  const out = resolve(arg('--out') || join('out', slug))
  const source = arg('--source')
  const src = source && resolve(source)
  if (src) {
    await checkDirectory(src)
    if (contains(src, out) || contains(out, src)) throw new Error('源目录和输出目录不能相同或互相包含')
  }
  await checkOutput(out)
  const ext = meta.previewImage?.match(/\.(jpe?g|png|webp|gif)(?:\?|$)/i)?.[1] || 'jpg'
  const preview = meta.previewImage ? `workshop-${meta.id}.${ext}` : null
  const files = src ? await collectFiles(src, preview) : []
  const manifest = new Set(['README.md', 'info.ini'])
  const uploads = new Map()
  await mkdir(dirname(out), { recursive: true })
  const stage = await mkdtemp(join(dirname(out), '.archive-'))
  try {
    await mkdir(join(stage, 'assets'), { recursive: true })

    // 预览图
    if (meta.previewImage) {
      const bytes = await downloadPreview(meta.previewImage, join(stage, 'assets', preview))
      manifest.add(`assets/${preview}`)
      console.log(`✓ 预览图 ${bytes} bytes`)
    }

    // README / info.ini
    await writeFile(join(stage, 'README.md'), renderReadme(meta, { slug, sourceState: state, note }), 'utf8')
    await writeFile(join(stage, 'info.ini'), renderInfoIni(meta, slug), 'utf8')
    console.log(`✓ README.md / info.ini`)

    for (const f of files) {
      if (manifest.has(f.rel)) continue
      const dest = join(stage, f.rel)
      await mkdir(dirname(dest), { recursive: true })
      await copyFile(f.abs, dest, constants.COPYFILE_EXCL)
      manifest.add(f.rel)
    }

    // 只读取本次生成的文件，避免推送期间重新打开可变的输出路径。
    if (has('--push')) {
      for (const rel of manifest) uploads.set(rel, await readFile(join(stage, rel)))
    }
    await publishArchive(stage, out)
  } catch (err) {
    await rm(stage, { recursive: true, force: true })
    throw err
  }

  // 推送
  if (has('--push')) {
    console.log('待上传文件：\n' + [...manifest].join('\n'))
    const user = await currentUser()
    await ensureRepo(slug, `Steam Workshop ${meta.id} archive — ${meta.title.slice(0, 80)}`, has('--public'))
    for (const [rel, buf] of uploads) {
      await putFile(user.login, slug, rel, buf, `Archive workshop ${meta.id}: ${rel}`)
    }
    console.log(`✓ 已推送 https://github.com/${user.login}/${slug}`)
  }

  console.log(`\n完成：${out}`)
}

main().catch(e => { console.error('✗ ' + e.message); process.exitCode = 1 })
