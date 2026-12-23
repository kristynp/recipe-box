import { describe, expect, it } from 'vitest'
import { bestUnderCap, checkPhotoFile, JPEG_QUALITIES, MAX_UPLOAD_BYTES } from './photoUpload'
import { MAX_PHOTO_DATA_URL_LENGTH } from './recipePhoto'

describe('checkPhotoFile', () => {
  it('accepts any image type, and a file with no type (decoding decides)', () => {
    for (const type of ['image/jpeg', 'image/png', 'image/heic', 'image/webp', '']) {
      expect(checkPhotoFile({ type, size: 3_000_000 }), type).toBeNull()
    }
  })

  it('refuses files that are not images', () => {
    for (const type of ['application/pdf', 'text/plain', 'video/mp4', 'text/html']) {
      expect(checkPhotoFile({ type, size: 1000 }), type).toBe('notImage')
    }
  })

  it('refuses files over 25 MB, and keeps one exactly at the limit', () => {
    expect(MAX_UPLOAD_BYTES).toBe(25 * 1024 * 1024)
    expect(checkPhotoFile({ type: 'image/jpeg', size: MAX_UPLOAD_BYTES })).toBeNull()
    expect(checkPhotoFile({ type: 'image/jpeg', size: MAX_UPLOAD_BYTES + 1 })).toBe('tooBig')
  })

  it('says a large non-image is not an image, the more useful message', () => {
    expect(checkPhotoFile({ type: 'video/mp4', size: MAX_UPLOAD_BYTES * 2 })).toBe('notImage')
  })
})

describe('bestUnderCap', () => {
  const ofLength = (length: number) => 'd'.repeat(length)

  it('keeps the best quality when it fits, without trying lower ones', () => {
    const tried: number[] = []
    const result = bestUnderCap((q) => {
      tried.push(q)
      return ofLength(20_000)
    })
    expect(result).toBe(ofLength(20_000))
    expect(tried).toEqual([0.7])
  })

  it('falls back to the lower quality when the best is over the cap', () => {
    const sizes: Record<number, number> = { 0.7: MAX_PHOTO_DATA_URL_LENGTH + 1, 0.5: MAX_PHOTO_DATA_URL_LENGTH }
    const tried: number[] = []
    const result = bestUnderCap((q) => {
      tried.push(q)
      return ofLength(sizes[q])
    })
    expect(tried).toEqual([...JPEG_QUALITIES])
    expect(result).toHaveLength(MAX_PHOTO_DATA_URL_LENGTH)
  })

  it('is null when even the lowest quality is over the cap', () => {
    expect(bestUnderCap(() => ofLength(MAX_PHOTO_DATA_URL_LENGTH + 1))).toBeNull()
  })
})
