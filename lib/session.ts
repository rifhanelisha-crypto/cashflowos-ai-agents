// Signed login cookie. Uses Web Crypto so it works in proxy.ts and on the server.
// Cookie value: "<uid>.<expires>.<signature>", where uid is "owner" (passcode
// login) or a user id. The signature key is derived from your server secrets,
// so it can't be forged — and changing APP_PASSCODE logs everyone out.

export const SESSION_COOKIE = 'cfo_session'
export const SESSION_DAYS = 30

const enc = new TextEncoder()

async function key() {
  const seed = `elisha-session-v1|${(process.env.APP_PASSCODE ?? '').trim()}|${(process.env.SUPABASE_SERVICE_ROLE_KEY ?? '').trim()}`
  const raw = await crypto.subtle.digest('SHA-256', enc.encode(seed))
  return crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
}

const b64url = (buf: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function sign(body: string) {
  return b64url(await crypto.subtle.sign('HMAC', await key(), enc.encode(body)))
}

export async function signSession(uid: string) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_DAYS * 86400
  const body = `${uid}.${exp}`
  return `${body}.${await sign(body)}`
}

// Returns the uid if the cookie is genuine and not expired, else null.
export async function verifySession(token: string | undefined | null): Promise<string | null> {
  if (!token) return null
  const parts = token.split('.')
  if (parts.length !== 3) return null
  const [uid, exp, sig] = parts
  if (!/^(owner|\d+)$/.test(uid) || !(Number(exp) > Date.now() / 1000)) return null
  const expected = await sign(`${uid}.${exp}`)
  if (expected.length !== sig.length) return null
  let diff = 0
  for (let i = 0; i < sig.length; i++) diff |= expected.charCodeAt(i) ^ sig.charCodeAt(i)
  return diff === 0 ? uid : null
}

export const cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: 'lax' as const,
  path: '/',
  maxAge: SESSION_DAYS * 86400,
}
