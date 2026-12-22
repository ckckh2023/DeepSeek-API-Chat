import { beforeEach, describe, expect, it, vi } from 'vitest'
import * as db from '../db.js'
import { EXPORT_FORMAT_VERSION } from './format.js'
import { importArchive } from './importArchive.js'
import { INDEX_PATH, MANIFEST_PATH, imagePath, sessionPath } from './paths.js'
import { writeArchive } from './zipWriter.js'

// 导入只写 IndexedDB 暂存，这里把存储层替换成内存记录，专注验证条目筛选逻辑。
vi.mock('../db.js', () => ({
  addStagingSessions: vi.fn(async () => {}),
  saveStagingFiles: vi.fn(async () => {}),
  updateStagingFileTypes: vi.fn(async () => {}),
}))

const ISO = '2026-01-01T00:00:00.000Z'

type Entry = { name: string; blob: Blob }

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4])

/** 构造单条用户消息的会话；带 image 时额外引用一张本会话目录下的图片。 */
const sessionFile = (id: string, image?: { id: string; name: string }) => {
  const fragments = image
    ? [
        {
          type: 'FILE',
          files: [
            {
              id: image.id,
              file_name: image.name,
              file_size: png.byteLength,
              token_usage: null,
              inserted_at: ISO,
              export_path: imagePath(id, image.id, image.name),
              is_image: true,
              width: null,
              height: null,
            },
          ],
        },
        { type: 'REQUEST', content: 'hi' },
      ]
    : [{ type: 'REQUEST', content: 'hi' }]
  return {
    id,
    title: id,
    pinned: false,
    current_message_id: 1,
    inserted_at: ISO,
    updated_at: ISO,
    messages: [
      {
        id: 1,
        parent_id: null,
        role: 'USER',
        status: 'FINISHED',
        thinking_enabled: false,
        search_enabled: false,
        accumulated_token_usage: 0,
        inserted_at: ISO,
        fragments,
      },
    ],
  }
}

const indexEntry = (id: string) => ({
  id,
  title: id,
  pinned: false,
  message_count: 1,
  inserted_at: ISO,
  updated_at: ISO,
})

const json = (value: unknown): Entry => ({
  name: '',
  blob: new Blob([JSON.stringify(value)]),
})

const named = (name: string, blob: Blob): Entry => ({ name, blob })
const manifest: Entry = named(MANIFEST_PATH, json({ export_format_version: EXPORT_FORMAT_VERSION }).blob)

const toFile = async (entries: Entry[]): Promise<File> => {
  const blob = await writeArchive(entries)
  return new File([blob], 'history.zip', { type: 'application/zip' })
}

const savedSessionIds = () =>
  vi
    .mocked(db.addStagingSessions)
    .mock.calls.flatMap(([sessions]) => sessions.map((session) => session.id))
const savedFileIds = () =>
  vi.mocked(db.saveStagingFiles).mock.calls.flatMap(([files]) => files.map((file) => file.id))

describe('importArchive 选择性导入', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('跳过未勾选会话时，其图片条目不应导致导入失败（index 在前的桌面/官方结构）', async () => {
    const aImage = { id: 'a-img', name: 'a.png' }
    const bImage = { id: 'b-img', name: 'b.png' }
    const file = await toFile([
      manifest,
      named(sessionPath('sa'), json(sessionFile('sa', aImage)).blob),
      named(sessionPath('sb'), json(sessionFile('sb', bImage)).blob),
      named(INDEX_PATH, json([indexEntry('sa'), indexEntry('sb')]).blob),
      named(imagePath('sa', aImage.id, aImage.name), new Blob([png])),
      named(imagePath('sb', bImage.id, bImage.name), new Blob([png])),
    ])

    await expect(importArchive(file, undefined, new Set(['sa']))).resolves.toBeUndefined()

    expect(savedSessionIds()).toEqual(['sa'])
    // 已勾选会话的图片照常写入；未勾选会话的图片被丢弃。
    expect(savedFileIds()).toEqual(['a-img'])
  })

  it('跳过未勾选会话时，其图片条目不应导致导入失败（会话与图片交错的移动端结构）', async () => {
    const aImage = { id: 'a-img', name: 'a.png' }
    const bImage = { id: 'b-img', name: 'b.png' }
    const file = await toFile([
      manifest,
      named(sessionPath('sa'), json(sessionFile('sa', aImage)).blob),
      named(imagePath('sa', aImage.id, aImage.name), new Blob([png])),
      named(sessionPath('sb'), json(sessionFile('sb', bImage)).blob),
      named(imagePath('sb', bImage.id, bImage.name), new Blob([png])),
      named(INDEX_PATH, json([indexEntry('sa'), indexEntry('sb')]).blob),
    ])

    await expect(importArchive(file, undefined, new Set(['sa']))).resolves.toBeUndefined()

    expect(savedSessionIds()).toEqual(['sa'])
    expect(savedFileIds()).toEqual(['a-img'])
  })

  it('全选时两个会话及其图片都写入', async () => {
    const aImage = { id: 'a-img', name: 'a.png' }
    const bImage = { id: 'b-img', name: 'b.png' }
    const file = await toFile([
      manifest,
      named(sessionPath('sa'), json(sessionFile('sa', aImage)).blob),
      named(sessionPath('sb'), json(sessionFile('sb', bImage)).blob),
      named(INDEX_PATH, json([indexEntry('sa'), indexEntry('sb')]).blob),
      named(imagePath('sa', aImage.id, aImage.name), new Blob([png])),
      named(imagePath('sb', bImage.id, bImage.name), new Blob([png])),
    ])

    await expect(importArchive(file, undefined, new Set(['sa', 'sb']))).resolves.toBeUndefined()

    expect(savedSessionIds().sort()).toEqual(['sa', 'sb'])
    expect(savedFileIds().sort()).toEqual(['a-img', 'b-img'])
  })

  it('真正无法识别的条目仍判定为文件不完整', async () => {
    const file = await toFile([manifest, named('stray.txt', new Blob(['x']))])

    await expect(importArchive(file, undefined, new Set())).rejects.toMatchObject({
      key: 'backupIncomplete',
    })
  })
})