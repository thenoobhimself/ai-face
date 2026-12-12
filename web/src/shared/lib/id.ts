/** Cryptographically random identifiers (Web Crypto). */
export function randomId(prefix = ''): string {
  return prefix + crypto.randomUUID()
}

/** URL-safe random token (default 32 bytes = 256 bits), for invitation links. */
export function randomToken(bytes = 32): string {
  const buf = crypto.getRandomValues(new Uint8Array(bytes))
  let bin = ''
  for (const b of buf) bin += String.fromCharCode(b)
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}
