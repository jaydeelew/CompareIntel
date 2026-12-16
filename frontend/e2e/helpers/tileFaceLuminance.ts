import { inflateSync } from 'node:zlib'

interface DecodedPng {
  width: number
  height: number
  channels: number
  data: Buffer
}

/** Decode an 8-bit non-interlaced PNG (Playwright screenshots). */
export function decodePng(buf: Buffer): DecodedPng {
  if (buf.toString('ascii', 1, 4) !== 'PNG') {
    throw new Error('not a png')
  }
  let offset = 8
  let width = 0
  let height = 0
  let bitDepth = 8
  let colorType = 6
  const idat: Buffer[] = []
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32BE(offset)
    const type = buf.toString('ascii', offset + 4, offset + 8)
    const data = buf.subarray(offset + 8, offset + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
    } else if (type === 'IDAT') {
      idat.push(data)
    } else if (type === 'IEND') {
      break
    }
    offset += 12 + len
  }
  const channels = colorType === 6 ? 4 : colorType === 2 ? 3 : 0
  if (channels === 0 || bitDepth !== 8) {
    throw new Error(`unsupported png color type ${colorType} depth ${bitDepth}`)
  }
  const raw = inflateSync(Buffer.concat(idat))
  const stride = width * channels
  const out = Buffer.alloc(height * stride)
  let i = 0
  for (let y = 0; y < height; y++) {
    const filter = raw[i++]
    const row = y * stride
    const prev = y > 0 ? out.subarray(row - stride, row) : null
    for (let x = 0; x < stride; x++) {
      const left = x >= channels ? out[row + x - channels] : 0
      const up = prev ? prev[x] : 0
      const ul = prev && x >= channels ? prev[x - channels] : 0
      const sample = raw[i++]
      let value = sample
      if (filter === 1) value = (sample + left) & 255
      else if (filter === 2) value = (sample + up) & 255
      else if (filter === 3) value = (sample + ((left + up) >> 1)) & 255
      else if (filter === 4) {
        const p = left + up - ul
        const pa = Math.abs(p - left)
        const pb = Math.abs(p - up)
        const pc = Math.abs(p - ul)
        const pred = pa <= pb && pa <= pc ? left : pb <= pc ? up : ul
        value = (sample + pred) & 255
      } else if (filter !== 0) {
        throw new Error(`unsupported png filter ${filter}`)
      }
      out[row + x] = value
    }
  }
  return { width, height, channels, data: out }
}

/**
 * Mean relative luminance of the tile's upper band.
 * The unflipped back face is a light panel there; the front is the dark glass icon.
 */
export function upperBandLuminance(png: Buffer): number {
  const { width, height, channels, data } = decodePng(png)
  const y0 = Math.floor(height * 0.06)
  const y1 = Math.max(y0 + 1, Math.floor(height * 0.2))
  const x0 = Math.floor(width * 0.15)
  const x1 = Math.max(x0 + 1, Math.floor(width * 0.85))
  let sum = 0
  let count = 0
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const i = (y * width + x) * channels
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      sum += 0.2126 * r + 0.7152 * g + 0.0722 * b
      count++
    }
  }
  return sum / count
}
