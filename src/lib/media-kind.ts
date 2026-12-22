export type TMediaKind = 'audio' | 'video'

// Containers that can hold either (ogg, 3gp) are left out.
const KIND_BY_EXTENSION: Partial<Record<string, TMediaKind>> = {
  mp3: 'audio',
  wav: 'audio',
  flac: 'audio',
  aac: 'audio',
  m4a: 'audio',
  opus: 'audio',
  wma: 'audio',
  mp4: 'video',
  webm: 'video',
  mov: 'video',
  m4v: 'video',
  ogv: 'video'
}

/** Tells audio from video without loading the file; undefined when it can't be known. */
export function getMediaKind(url: string, mimeType?: string): TMediaKind | undefined {
  if (mimeType?.startsWith('audio/')) return 'audio'
  if (mimeType?.startsWith('video/')) return 'video'
  try {
    const extension = new URL(url).pathname.split('.').pop()?.toLowerCase()
    return extension ? KIND_BY_EXTENSION[extension] : undefined
  } catch {
    return undefined
  }
}
