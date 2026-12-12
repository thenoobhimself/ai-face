/** Absolute http(s) URL from a relative one, against the current page. */
export function toAbsoluteUrl(url: string, base: string = window.location.href): string {
  return new URL(url, base).href
}

/** ws(s):// URL from a relative path: same origin, wss when the page is https. */
export function toWebSocketUrl(url: string, base: string = window.location.href): string {
  const u = new URL(url, base)
  if (u.protocol === 'https:') u.protocol = 'wss:'
  else if (u.protocol === 'http:') u.protocol = 'ws:'
  return u.href
}
