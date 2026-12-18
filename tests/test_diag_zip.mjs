import test from 'node:test'
import assert from 'node:assert/strict'
import { crc32 } from 'node:zlib'
import { __overlayTest } from '../index.js'

const { zipStore } = __overlayTest

test('zipStore: 本地头 / 中央目录 / EOCD 结构与 CRC32', () => {
  const files = [
    { name: 'README.txt', data: 'hello zip' },
    { name: 'diagnostics.json', data: '{"ok":true}' },
  ]
  const z = zipStore(files)

  // 本地文件头
  assert.equal(z.readUInt32LE(0), 0x04034b50)
  const nameLen = z.readUInt16LE(26)
  assert.equal(z.slice(30, 30 + nameLen).toString('utf8'), 'README.txt')
  const dataLen = z.readUInt32LE(18)
  assert.equal(dataLen, 9)
  assert.equal(z.readUInt32LE(14), crc32(Buffer.from('hello zip')))
  assert.equal(z.slice(30 + nameLen, 30 + nameLen + dataLen).toString('utf8'), 'hello zip')

  // EOCD 在末尾
  const eocd = z.length - 22
  assert.equal(z.readUInt32LE(eocd), 0x06054b50)
  assert.equal(z.readUInt16LE(eocd + 8), 2)
  assert.equal(z.readUInt16LE(eocd + 10), 2)
  const cdOff = z.readUInt32LE(eocd + 16)
  assert.equal(z.readUInt32LE(cdOff), 0x02014b50)
  const cName = z.slice(cdOff + 46, cdOff + 46 + z.readUInt16LE(cdOff + 28)).toString('utf8')
  assert.equal(cName, 'README.txt')
  assert.equal(z.readUInt32LE(cdOff + 16), crc32(Buffer.from('hello zip')))
})
