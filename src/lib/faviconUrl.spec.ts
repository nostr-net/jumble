import { expect, it } from 'vitest'
import { faviconUrl } from './faviconUrl'

it('keeps existing escapes when filling a value as it is', () => {
  expect(faviconUrl('{+href}', 'https://a.example/a%20b')).toBe('https://a.example/a%20b')
})

it.each([
  ['https://i.example/{hostname}.ico', 'https://i.example/a.example.ico'],
  ['{+origin}/icon.png', 'https://a.example:8080/icon.png'],
  ['https://i.example/?u={href}', 'https://i.example/?u=https%3A%2F%2Fa.example%3A8080%2Fp'],
  ['https://i.example/icon{?hostname,port}', 'https://i.example/icon?hostname=a.example&port=8080'],
  ['https://i.example/icon?s=1{&hostname}', 'https://i.example/icon?s=1&hostname=a.example'],
  ['https://i.example{/hostname}{unknown}', 'https://i.example/a.example']
])('fills %s', (template, expected) => {
  expect(faviconUrl(template, 'https://a.example:8080/p')).toBe(expected)
})
