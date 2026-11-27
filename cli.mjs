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

import { mkdir, writeFile, cp, readdir } from 'node:fs/promises'
import { join, resolve, basename } from 'node:path'
import { fetchWorkshop, downloadPreview, parseId } from './lib/fetch.mjs'
import { renderReadme, renderInfoIni, suggestSlug } from './lib/render.mjs'
import { ensureRepo, putFile, currentUser } from './lib/github.mjs'

const [, , cmd, ...rest] = process.argv

function arg(name, fallback = null) {
  const i = rest.indexOf(name)
  return i >= 0 ? (rest[i + 1] ?? null) : fallback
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
  --push           推送到 GitHub（需设置 GITHUB_TOKEN）
  --json           JSON 格式输出`)
}

async function collectFiles(dir, prefix = '') {
  const out = []
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${e.name}` : e.name
    if (e.isDirectory()) out.push(...await collectFiles(join(dir, e.name), rel))
    else if (!rel.includes('/obj/') && !rel.startsWith('obj/')) out.push({ rel, abs: join(dir, e.name) })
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
  const out = resolve(arg('--out') || join(process.cwd(), 'out', slug))

  await mkdir(join(out, 'assets'), { recursive: true })

  // 预览图
  if (meta.previewImage) {
    const ext = meta.previewImage.match(/\.(jpe?g|png|webp|gif)(?:\?|$)/i)?.[1] || 'jpg'
    const bytes = await downloadPreview(meta.previewImage, join(out, 'assets', `workshop-${meta.id}.${ext}`))
    console.log(`✓ 预览图 ${bytes} bytes`)
  }

  // README / info.ini
  await writeFile(join(out, 'README.md'), renderReadme(meta, { slug, sourceState: state, note }), 'utf8')
  await writeFile(join(out, 'info.ini'), renderInfoIni(meta, slug), 'utf8')
  console.log(`✓ README.md / info.ini`)

  // 额外源码
  const sourceDir = arg('--source')
  if (sourceDir) {
    const files = await collectFiles(resolve(sourceDir))
    for (const f of files) {
      const dest = join(out, f.rel)
      await mkdir(join(dest, '..'), { recursive: true })
      await (await import('node:fs/promises')).copyFile(f.abs, dest)
    }
    console.log(`✓ 复制 ${files.length} 个源文件`)
  }

  // 推送
  if (has('--push')) {
    const user = await currentUser()
    await ensureRepo(slug, `Steam Workshop ${meta.id} archive — ${meta.title.slice(0, 80)}`)
    const files = await collectFiles(out)
    for (const f of files) {
      const buf = await (await import('node:fs/promises')).readFile(f.abs)
      await putFile(user.login, slug, f.rel, buf, `Archive workshop ${meta.id}: ${f.rel}`)
    }
    console.log(`✓ 已推送 https://github.com/${user.login}/${slug}`)
  }

  console.log(`\n完成：${out}`)
}

main().catch(e => { console.error('✗ ' + e.message); process.exitCode = 1 })
