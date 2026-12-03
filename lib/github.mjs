/**
 * GitHub 仓库创建与文件上传（仅用 fetch，零依赖）。
 * token 从 process.env.GITHUB_TOKEN 读取。
 */

const API = 'https://api.github.com'

function token() {
  const t = process.env.GITHUB_TOKEN || process.env.DSH_GITHUB_TOKEN
  if (!t) throw new Error('请先设置 GITHUB_TOKEN 环境变量')
  return t
}

function headers(json = false) {
  const h = {
    Authorization: `Bearer ${token()}`,
    'User-Agent': 'steam-workshop-archiver',
    Accept: 'application/vnd.github+json'
  }
  if (json) h['Content-Type'] = 'application/json; charset=utf-8'
  return h
}

async function check(res, action) {
  if (res.ok) return res.json()
  const body = await res.text()
  let msg = body
  try { msg = JSON.parse(body).message || body } catch {}
  throw new Error(`${action} 失败: HTTP ${res.status} — ${msg}`)
}

/** 确保仓库存在（owner 为已认证用户） */
export async function ensureRepo(name, description = '', publishPublicly = false) {
  const res = await fetch(`${API}/user/repos`, {
    method: 'POST',
    headers: headers(true),
    body: JSON.stringify({
      name,
      description, // 建议传 ASCII，避免中文被转成 ?
      private: !publishPublicly,
      auto_init: false,
      license_template: 'mit'
    })
  })
  if (res.status === 422) {
    // 已存在则继续
    const ex = await fetch(`${API}/repos/${(await (await fetch(`${API}/user`, { headers: headers() })).json()).login}/${name}`, { headers: headers() })
    if (ex.ok) {
      const repo = await ex.json()
      if (!repo.private && !publishPublicly) throw new Error('目标为公开仓库，请使用 --public 确认公开上传')
      return repo
    }
  }
  return check(res, `创建仓库 ${name}`)
}

/** 上传单个文件（新建或更新，自动取 SHA） */
export async function putFile(owner, repo, path, content, message, branch = 'main') {
  const isBuffer = Buffer.isBuffer(content)
  const b64 = isBuffer ? content.toString('base64') : Buffer.from(content, 'utf8').toString('base64')

  let sha
  const cur = await fetch(`${API}/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}?ref=${branch}`, { headers: headers() })
  if (cur.ok) sha = (await cur.json()).sha

  const body = { message, content: b64, branch }
  if (sha) body.sha = sha

  const res = await fetch(`${API}/repos/${owner}/${repo}/contents/${encodeURIComponent(path)}`, {
    method: 'PUT',
    headers: headers(true),
    body: JSON.stringify(body)
  })
  return check(res, `上传 ${repo}/${path}`)
}

export async function currentUser() {
  const res = await fetch(`${API}/user`, { headers: headers() })
  return check(res, '读取用户信息')
}
