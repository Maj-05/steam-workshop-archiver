import test from 'node:test'
import assert from 'node:assert/strict'
import { parseId } from '../lib/fetch.mjs'
import { renderReadme, renderInfoIni, suggestSlug } from '../lib/render.mjs'

test('parseId 支持纯数字', () => {
  assert.equal(parseId('3595527414'), '3595527414')
})

test('parseId 支持完整 URL', () => {
  assert.equal(parseId('https://steamcommunity.com/sharedfiles/filedetails/?id=3595527414'), '3595527414')
})

test('parseId 支持带其他参数的 URL', () => {
  assert.equal(parseId('https://steamcommunity.com/sharedfiles/filedetails/?id=3606098654&searchtext=test'), '3606098654')
})

test('parseId 对无效输入返回 null', () => {
  assert.equal(parseId('hello'), null)
  assert.equal(parseId(''), null)
})

test('suggestSlug 生成 ASCII slug', () => {
  assert.equal(suggestSlug('Matchmaking mod (WIP)', '3640457193'), 'duckov-matchmaking-mod-wip')
  assert.equal(suggestSlug('纯中文标题', '123'), 'workshop-123')
})

test('renderReadme 包含标题、工坊链接、状态', () => {
  const meta = { id: '3595527414', title: '三角洲击杀反馈', url: 'https://steamcommunity.com/sharedfiles/filedetails/?id=3595527414', description: '加入击杀音效', appId: '3167020', author: 'MajMaj' }
  const md = renderReadme(meta, { sourceState: 'archive' })
  assert.match(md, /# 三角洲击杀反馈/)
  assert.match(md, /3595527414/)
  assert.match(md, /无源码/)
  assert.match(md, /加入击杀音效/)
})

test('renderInfoIni 包含 publishedFileId', () => {
  const meta = { id: '3595527414', title: '三角洲击杀反馈', description: '加入击杀音效' }
  const ini = renderInfoIni(meta, 'kill-feedback')
  assert.match(ini, /name = kill-feedback/)
  assert.match(ini, /publishedFileId = 3595527414/)
})
