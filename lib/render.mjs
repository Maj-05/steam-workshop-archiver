/**
 * 把工坊元数据渲染成 GitHub 仓库文件（README / info.ini）。
 */

/** 把工坊描述转成适合 README 的正文（转义 HTML 残留、保留换行） */
function cleanDescription(desc = '') {
  return desc.split('\n').map(line => line.trim()).filter(Boolean).join('\n\n')
}

/** 从标题生成建议的英文仓库名 slug */
export function suggestSlug(title = '', id = '') {
  const ascii = title
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 5)
    .join('-')
    .replace(/-+/g, '-')
  return ascii ? `duckov-${ascii}` : `workshop-${id}`
}

/**
 * 生成 README.md
 * @param {object} meta fetchWorkshop 的返回
 * @param {object} opt { slug, repoOwner, note, sourceState }
 */
export function renderReadme(meta, opt = {}) {
  const {
    slug = suggestSlug(meta.title, meta.id),
    repoOwner = 'Maj-05',
    note = '',
    sourceState = 'unknown'
  } = opt

  const stateMap = {
    source: '✅ 已归档完整源码',
    partial: '⚠️ 已归档重写版 / 相近实现源码',
    binary: '⚠️ 仅归档编译产物与配置（无 C# 源码）',
    archive: '❌ 仅归档工坊记录，无源码 / 无产物',
    unknown: 'ℹ️ 归档状态待确认'
  }

  const lines = [
    `# ${meta.title}`,
    '',
    `Steam 创意工坊 [${meta.id}](${meta.url}) 的归档。`,
    ''
  ]

  if (meta.appId) lines.push(`- 游戏 AppID: \`${meta.appId}\``)
  if (meta.author) lines.push(`- 作者: ${meta.author}`)
  lines.push(`- 归档状态: ${stateMap[sourceState] || sourceState}`)
  lines.push('')

  if (meta.description) {
    lines.push('## 原工坊描述', '', '> ' + cleanDescription(meta.description).split('\n').join('\n> '), '')
  }

  if (note) lines.push('## 说明', '', note, '')

  const fileLines = {
    source: '- `src/` — 完整源码',
    partial: '- `src/` — 重写版 / 相近实现源码',
    binary: '- 各模组目录 — 编译产物（DLL）与配置（cfg）',
    archive: '- 本仓库仅含工坊记录与预览图，暂无可用源码或产物',
    unknown: '- `src/` — 源码（如有）'
  }

  lines.push(
    '## 文件',
    '',
    '- `assets/` — 工坊预览图',
    fileLines[sourceState] || fileLines.unknown,
    '',
    '## 相关',
    '',
    `- [xvrsl/duckov_modding](https://github.com/xvrsl/duckov_modding) — Duckov 模组加载与开发约定`,
    '',
    '## 许可',
    '',
    'MIT。游戏本体、Unity 及第三方素材版权归各自所有者；本仓库仅归档作者本人编写的内容。',
    ''
  )

  return lines.join('\n')
}

/** 生成 info.ini（Mod 元数据模板） */
export function renderInfoIni(meta, modName) {
  const name = modName || suggestSlug(meta.title, meta.id)
  return [
    `name = ${name}`,
    `displayName = ${meta.title}`,
    `description = ${meta.description.split('\n')[0].slice(0, 200)}`,
    `publishedFileId = ${meta.id}`,
    ''
  ].join('\n')
}
