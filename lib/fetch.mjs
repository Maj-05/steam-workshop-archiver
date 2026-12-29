/**
 * Steam 创意工坊页面抓取 —— 零依赖，仅用 Node 内置 fetch。
 * 输出规范化后的元数据对象。
 */

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36'
const COOKIE = 'birthtime=283993201; lastagecheckage=1-January-1979; wants_mature_content=1'

const Filedetails_RE = /steamcommunity\.com\/sharedfiles\/filedetails\/\?id=(\d+)/

/** 从各种输入里提取工坊数字 ID */
export function parseId(input = '') {
  const s = String(input).trim()
  if (/^\d+$/.test(s)) return s
  const m = s.match(Filedetails_RE) || s.match(/id=(\d+)/)
  return m ? m[1] : null
}

function decode(s = '') {
  return s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&')
}

function stripTags(html = '') {
  return decode(html.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' '))
    .replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim()
}

/**
 * 抓取单个工坊项。
 * @param {string} idOrUrl
 * @returns {Promise<{id,title,description,previewImage,appId,author,url}>}
 */
export async function fetchWorkshop(idOrUrl) {
  const id = parseId(idOrUrl)
  if (!id) throw new Error(`无法从「${idOrUrl}」解析出工坊 ID`)

  const url = `https://steamcommunity.com/sharedfiles/filedetails/?id=${id}`
  const res = await fetch(url, { headers: { 'User-Agent': UA, Cookie: COOKIE } })
  if (!res.ok) throw new Error(`抓取失败: HTTP ${res.status} (${url})`)

  const html = await res.text()

  const titleMatch = html.match(/<div class="workshopItemTitle[^"]*">([^<]+)</)
  const title = titleMatch ? decode(titleMatch[1].trim()) : `Workshop ${id}`

  const descMatch = html.match(/<div class="workshopItemDescription" id="highlightContent">([\s\S]*?)<\/div>/)
  const description = descMatch ? stripTags(descMatch[1]) : ''

  // 主图 id 是 previewImageMain（部分页面则是 previewImage）
  const imgMatch = html.match(/<img id="previewImageMain"[^>]*src="([^"]+)"/) ||
    html.match(/<img id="previewImage"[^>]*src="([^"]+)"/) ||
    html.match(/<img[^>]+class="workshopItemPreviewImageMain"[^>]*src="([^"]+)"/)
  let previewImage = imgMatch ? decode(imgMatch[1]) : null
  // 把缩略图参数换成大图，去掉 trans.gif 占位
  if (previewImage && !previewImage.includes('trans.gif')) {
    previewImage = previewImage
      .replace(/imw=\d+&imh=\d+[^&]*/g, 'imw=1920&imh=1080')
      .replace(/([?&])impolicy=[^&]*/g, '')
      .replace(/([?&])imcolor=[^&]*/g, '')
  } else if (previewImage?.includes('trans.gif')) {
    previewImage = null
  }

  const appMatch = html.match(/workshopItemApp[^>]*>[\s\S]*?appid=(\d+)/) ||
    html.match(/<a[^>]+href="https:\/\/steamcommunity\.com\/app\/(\d+)"/)
  const appId = appMatch ? appMatch[1] : null

  const authorMatch = html.match(/workshopItemAuthorName[^>]*>[\s\S]*?<a[^>]*>([^<]+)</)
  const author = authorMatch ? decode(authorMatch[1].trim()) : null

  return { id, title, description, previewImage, appId, author, url }
}

/** 下载预览图到指定路径，返回字节数 */
export async function downloadPreview(url, dest) {
  if (!url) return 0
  const res = await fetch(url, { headers: { 'User-Agent': UA } })
  if (!res.ok) throw new Error(`预览图下载失败: HTTP ${res.status}`)
  const buf = Buffer.from(await res.arrayBuffer())
  const ascii = (start, end) => buf.toString('latin1', start, end)
  const jpeg = buf.length > 10 && buf.readUInt16BE() === 0xffd8 && buf.readUInt16BE(buf.length - 2) === 0xffd9
  const png = buf.length >= 57 && buf.toString('hex', 0, 8) === '89504e470d0a1a0a' &&
    ascii(12, 16) === 'IHDR' && ascii(buf.length - 8, buf.length - 4) === 'IEND'
  const gif = buf.length > 13 && /^GIF8[79]a$/.test(ascii(0, 6)) && buf.at(-1) === 0x3b
  const webp = buf.length > 20 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP' &&
    buf.readUInt32LE(4) + 8 === buf.length
  if (!(jpeg || png || gif || webp)) throw new Error('预览图格式无效或文件不完整')
  const { writeFile, mkdir } = await import('node:fs/promises')
  const { dirname } = await import('node:path')
  await mkdir(dirname(dest), { recursive: true })
  await writeFile(dest, buf)
  return buf.length
}
