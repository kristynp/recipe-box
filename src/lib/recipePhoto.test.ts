import { describe, expect, it } from 'vitest'
import {
  isAllowedLicense,
  isOwnPhoto,
  isCommonsFilePage,
  MAX_PHOTO_DATA_URL_LENGTH,
  needsCredit,
  photoCredit,
  sanitizePhoto,
  type RecipePhoto,
} from './recipePhoto'

const OWN: RecipePhoto = { source: 'own', dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=' }

const PHOTO: RecipePhoto = {
  dataUrl: 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD=',
  title: 'Spinach-Chickpea Curry',
  pageUrl: 'https://commons.wikimedia.org/wiki/File:Spinach-Chickpea_Curry_(3117324894).jpg',
  license: 'CC BY 2.0',
  author: 'Kari Sullivan from Austin, TX',
}

describe('isAllowedLicense', () => {
  it('allows public domain, CC0 and every CC BY version', () => {
    for (const license of ['Public domain', 'CC0', 'CC BY 1.0', 'CC BY 2.0', 'CC BY 2.5', 'CC BY 3.0', 'CC BY 4.0', 'CC BY 3.0 DE']) {
      expect(isAllowedLicense(license), license).toBe(true)
    }
  })

  it('refuses share-alike, non-commercial, no-derivatives and anything unknown', () => {
    for (const license of ['CC BY-SA 4.0', 'CC BY-NC 2.0', 'CC BY-ND 3.0', 'CC BY-NC-SA 4.0', 'GFDL', 'CC BY', 'cc0', '', 'CC BY 4.0 ']) {
      expect(isAllowedLicense(license), license).toBe(false)
    }
  })
})

describe('needsCredit', () => {
  it('is true for CC BY only', () => {
    expect(needsCredit('CC BY 4.0')).toBe(true)
    expect(needsCredit('CC0')).toBe(false)
    expect(needsCredit('Public domain')).toBe(false)
  })
})

describe('isCommonsFilePage', () => {
  it('accepts only https file pages on Commons', () => {
    expect(isCommonsFilePage(PHOTO.pageUrl)).toBe(true)
    expect(isCommonsFilePage('https://commons.wikimedia.org/wiki/File:')).toBe(false)
    expect(isCommonsFilePage('http://commons.wikimedia.org/wiki/File:A.jpg')).toBe(false)
    expect(isCommonsFilePage('https://commons.wikimedia.org/wiki/Category:Food')).toBe(false)
    expect(isCommonsFilePage('https://commons.wikimedia.org.evil.example/wiki/File:A.jpg')).toBe(false)
    expect(isCommonsFilePage('https://example.com/?u=https://commons.wikimedia.org/wiki/File:A.jpg')).toBe(false)
    expect(isCommonsFilePage('javascript:alert(1)//https://commons.wikimedia.org/wiki/File:A.jpg')).toBe(false)
    expect(isCommonsFilePage('https://commons.wikimedia.org/wiki/File:A b.jpg')).toBe(false)
  })
})

describe('sanitizePhoto', () => {
  it('keeps a valid photo as it is', () => {
    expect(sanitizePhoto(PHOTO)).toEqual(PHOTO)
    expect(sanitizePhoto({ ...PHOTO, dataUrl: 'data:image/png;base64,iVBORw0KGgo=' })).toBeDefined()
    expect(sanitizePhoto({ ...PHOTO, license: 'CC0', author: '' })).toBeDefined()
  })

  it('drops extra fields', () => {
    expect(sanitizePhoto({ ...PHOTO, extra: 'x' })).toEqual(PHOTO)
  })

  it('drops anything that is not a photo object', () => {
    for (const raw of [undefined, null, 'photo', 3, [PHOTO], {}]) expect(sanitizePhoto(raw)).toBeUndefined()
  })

  it('drops a photo whose data URL is not a base64 JPEG or PNG', () => {
    for (const dataUrl of [
      'https://upload.wikimedia.org/x.jpg',
      'data:image/svg+xml;base64,PHN2Zz4=',
      'data:image/gif;base64,R0lGOD==',
      'data:image/jpeg,raw',
      'data:image/jpeg;base64,not base64!',
      'data:text/html;base64,PGgxPg==',
      'javascript:alert(1)',
    ]) {
      expect(sanitizePhoto({ ...PHOTO, dataUrl }), dataUrl).toBeUndefined()
    }
  })

  it('drops a photo over the size cap, and keeps one just under it', () => {
    const prefix = 'data:image/jpeg;base64,'
    const fits = prefix + 'A'.repeat(MAX_PHOTO_DATA_URL_LENGTH - prefix.length)
    expect(sanitizePhoto({ ...PHOTO, dataUrl: fits })).toBeDefined()
    expect(sanitizePhoto({ ...PHOTO, dataUrl: fits + 'A' })).toBeUndefined()
  })

  it('drops a photo not from a Commons file page', () => {
    expect(sanitizePhoto({ ...PHOTO, pageUrl: 'https://example.com/photo' })).toBeUndefined()
    expect(sanitizePhoto({ ...PHOTO, pageUrl: 42 })).toBeUndefined()
  })

  it('drops a photo with a license that is not allowed', () => {
    expect(sanitizePhoto({ ...PHOTO, license: 'CC BY-SA 4.0' })).toBeUndefined()
    expect(sanitizePhoto({ ...PHOTO, license: undefined })).toBeUndefined()
  })

  it('drops a CC BY photo with no author to credit, or with fields of the wrong type', () => {
    expect(sanitizePhoto({ ...PHOTO, author: '  ' })).toBeUndefined()
    expect(sanitizePhoto({ ...PHOTO, author: null })).toBeUndefined()
    expect(sanitizePhoto({ ...PHOTO, title: 5 })).toBeUndefined()
  })
})

describe('sanitizePhoto with an own photo', () => {
  it('keeps an own photo, and reads a photo with no source as a Commons one', () => {
    expect(sanitizePhoto(OWN)).toEqual(OWN)
    const commons = sanitizePhoto(PHOTO)
    expect(commons).toEqual(PHOTO)
    expect(commons && isOwnPhoto(commons)).toBe(false)
    expect(isOwnPhoto(OWN)).toBe(true)
  })

  it('keeps only the data URL of an own photo, dropping anything else about it', () => {
    expect(sanitizePhoto({ ...PHOTO, source: 'own', exif: { gps: '1,2' } })).toEqual({
      source: 'own',
      dataUrl: PHOTO.dataUrl,
    })
  })

  it('holds an own photo to the same data URL rules and cap', () => {
    const prefix = 'data:image/jpeg;base64,'
    const fits = prefix + 'A'.repeat(MAX_PHOTO_DATA_URL_LENGTH - prefix.length)
    expect(sanitizePhoto({ source: 'own', dataUrl: fits })).toBeDefined()
    expect(sanitizePhoto({ source: 'own', dataUrl: fits + 'A' })).toBeUndefined()
    for (const dataUrl of ['https://example.com/me.jpg', 'data:image/svg+xml;base64,PHN2Zz4=', 'blob:x', 42, undefined]) {
      expect(sanitizePhoto({ source: 'own', dataUrl }), String(dataUrl)).toBeUndefined()
    }
  })

  it('drops a photo with an unknown source, whatever else it has', () => {
    for (const source of ['commons', 'camera', null, 1, '']) {
      expect(sanitizePhoto({ ...PHOTO, source }), String(source)).toBeUndefined()
    }
  })
})

describe('photoCredit', () => {
  it('credits a CC BY photo by author and license, linked to its page', () => {
    expect(photoCredit(PHOTO)).toEqual({
      text: 'Photo: Kari Sullivan from Austin, TX, CC BY 2.0, Wikimedia Commons',
      href: PHOTO.pageUrl,
    })
  })

  it('shows no credit for public domain or CC0 photos, or no photo', () => {
    expect(photoCredit({ ...PHOTO, license: 'CC0' })).toBeNull()
    expect(photoCredit({ ...PHOTO, license: 'Public domain' })).toBeNull()
    expect(photoCredit(undefined)).toBeNull()
  })

  it('shows no credit for the user’s own photo', () => {
    expect(photoCredit(OWN)).toBeNull()
  })
})
