type TRouteParams = Record<string, string>

function decodeParam(value: string) {
  try {
    return decodeURIComponent(value)
  } catch {
    // A stray "%" typed into the address bar must not break navigation.
    return value
  }
}

/**
 * Compiles a route such as `/users/:id`. Parameters match one path segment and are
 * decoded; case and a trailing slash don't matter.
 */
export function createRouteMatcher(route: string): (path: string) => TRouteParams | null {
  const names: string[] = []
  const source = route.replace(/:(\w+)/g, (_match, name: string) => {
    names.push(name)
    return '([^/]+)'
  })
  const pattern = new RegExp(`^${source}/?$`, 'i')
  return (path) => {
    const match = pattern.exec(path)
    if (!match) return null
    return Object.fromEntries(names.map((name, index) => [name, decodeParam(match[index + 1])]))
  }
}
