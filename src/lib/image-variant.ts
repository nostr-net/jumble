// Hosts documented to support on-the-fly image resizing: appending ?w=<pixels>
// to an image link makes their CDN serve the nearest of 240/360/480/720/1080 px.
const RESIZE_WIDTHS = [240, 360, 480, 720, 1080]

function supportsResize(hostname: string): boolean {
  return (
    hostname === 'blossom.band' ||
    hostname.endsWith('.blossom.band') ||
    hostname.endsWith('.nostr.build')
  )
}

/**
 * Returns a resized variant of `url` for hosts with documented on-the-fly
 * resize support, snapping `widthPx` to the nearest served size (ties round
 * up). Returns the input unchanged for any other host, for non-http(s) URLs
 * (including data/blob URLs), and for URLs that already carry a query string.
 */
export function getResizedImageUrl(url: string, widthPx: number): string {
  if (!url || !Number.isFinite(widthPx) || widthPx <= 0) return url

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return url
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return url
  if (parsed.search) return url
  if (!supportsResize(parsed.hostname)) return url

  let width = RESIZE_WIDTHS[RESIZE_WIDTHS.length - 1]
  let bestDistance = Infinity
  for (const step of RESIZE_WIDTHS) {
    const distance = Math.abs(step - widthPx)
    if (distance <= bestDistance) {
      bestDistance = distance
      width = step
    }
  }

  const hashIndex = url.indexOf('#')
  const base = hashIndex === -1 ? url : url.slice(0, hashIndex)
  const hash = hashIndex === -1 ? '' : url.slice(hashIndex)
  return `${base}?w=${width}${hash}`
}
