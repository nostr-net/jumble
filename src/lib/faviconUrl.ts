// Common favicon locations to try when the configured template fails, ordered
// from most to least common.
const FALLBACK_FAVICON_PATHS = [
  '/favicon.ico',
  '/favicon.svg',
  '/favicon.png',
  '/apple-touch-icon.png'
]

type TTemplateOperator = { first: string; separator: string; named?: boolean; raw?: boolean }

const TEMPLATE_OPERATORS: Partial<Record<string, TTemplateOperator>> = {
  '+': { first: '', separator: ',', raw: true },
  '#': { first: '#', separator: ',', raw: true },
  '.': { first: '.', separator: '.' },
  '/': { first: '/', separator: '/' },
  ';': { first: ';', separator: ';', named: true },
  '?': { first: '?', separator: '&', named: true },
  '&': { first: '&', separator: '&', named: true }
}
const DEFAULT_TEMPLATE_OPERATOR: TTemplateOperator = { first: '', separator: ',' }

/** Keeps what a URI allows, including escapes that are already there. */
function encodeReserved(value: string) {
  return encodeURI(value).replace(/%25([0-9a-f]{2})/gi, '%$1')
}

/** Fills a URI template (RFC 6570), such as `{hostname}`, `{+href}` or `{?hostname,port}`. */
export function faviconUrl(template: string, url: string | URL): string {
  const u = new URL(url)
  const parts: Partial<Record<string, string>> = {
    href: u.href,
    origin: u.origin,
    protocol: u.protocol,
    username: u.username,
    password: u.password,
    host: u.host,
    hostname: u.hostname,
    port: u.port,
    pathname: u.pathname,
    hash: u.hash,
    search: u.search
  }
  return template.replace(/\{([+#./;?&]?)([\w,:*]+)\}/g, (_match, symbol: string, list: string) => {
    const operator = TEMPLATE_OPERATORS[symbol] ?? DEFAULT_TEMPLATE_OPERATOR
    const values = list.split(',').flatMap((variable) => {
      const [name, length] = variable.replace('*', '').split(':')
      const part = parts[name]
      if (part === undefined) return []
      const value = length ? part.slice(0, Number(length)) : part
      const encoded = operator.raw ? encodeReserved(value) : encodeURIComponent(value)
      if (!operator.named) return [encoded]
      return [encoded || symbol !== ';' ? `${name}=${encoded}` : name]
    })
    return values.length ? operator.first + values.join(operator.separator) : ''
  })
}

export function faviconUrlCandidates(template: string, url: string | URL): string[] {
  const u = new URL(url)

  const candidates: string[] = []
  try {
    candidates.push(faviconUrl(template, u))
  } catch {
    // Ignore an invalid template and rely on the fallback paths below.
  }
  for (const path of FALLBACK_FAVICON_PATHS) {
    candidates.push(`${u.origin}${path}`)
  }

  return [...new Set(candidates)]
}
