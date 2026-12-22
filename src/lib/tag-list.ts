/** Checks untrusted data for the shape of event tags; throws when it isn't one. */
export function parseTagList(value: unknown): string[][] {
  const isTagList =
    Array.isArray(value) &&
    value.every((tag) => Array.isArray(tag) && tag.every((item) => typeof item === 'string'))
  if (!isTagList) throw new Error('Invalid tag list')
  return value
}
