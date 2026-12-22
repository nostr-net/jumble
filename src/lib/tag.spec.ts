import { describe, expect, it } from 'vitest'
import { getImetaInfoFromImetaTag } from './tag'

const url = 'https://media.example/clip.mp4'

describe('getImetaInfoFromImetaTag', () => {
  it('reads the poster, type and full description of a video', () => {
    expect(
      getImetaInfoFromImetaTag([
        'imeta',
        `url ${url}`,
        'm video/MP4',
        'alt A cat on a warm roof',
        'thumb https://media.example/small.jpg',
        'image https://media.example/full.jpg',
        'image https://media.example/mirror.jpg'
      ])
    ).toMatchObject({
      url,
      mimeType: 'video/mp4',
      alt: 'A cat on a warm roof',
      poster: 'https://media.example/full.jpg'
    })
  })

  it('ignores fields without a value and posters that are not web addresses', () => {
    const info = getImetaInfoFromImetaTag([
      'imeta',
      `url ${url}`,
      'dim',
      'alt ',
      'image javascript:alert(1)'
    ])
    expect(info).toEqual({ url, pubkey: undefined })
  })
})
