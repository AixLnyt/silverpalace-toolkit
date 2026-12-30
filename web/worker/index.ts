import { Hono, type Context } from 'hono'
import { deleteCookie, getCookie, getSignedCookie, setCookie, setSignedCookie } from 'hono/cookie'

type Env = { DB: D1Database; DISCORD_CLIENT_ID: string; DISCORD_CLIENT_SECRET: string; SESSION_SECRET: string }
type App = { Bindings: Env; Variables: { user: string } }

const app = new Hono<App>().basePath('/api')
const cookie = { path: '/', httpOnly: true, secure: true, sameSite: 'Lax' } as const
const redirectUri = (c: Context) => new URL('/api/callback', c.req.url).href

// 只接受本站送出的寫入請求
app.use(async (c, next) => {
  // 匯出工具不帶 cookie，改用一次性代碼或上傳憑證驗證
  const tool = ['/api/tool/token', '/api/tool/import'].includes(new URL(c.req.url).pathname)
  if (!tool && c.req.method !== 'GET' && c.req.header('Origin') !== new URL(c.req.url).origin) return c.text('forbidden', 403)
  await next()
})

app.get('/login', (c) => {
  const state = crypto.randomUUID()
  setCookie(c, 'state', state, { ...cookie, maxAge: 600 })
  const q = new URLSearchParams({ client_id: c.env.DISCORD_CLIENT_ID, redirect_uri: redirectUri(c), response_type: 'code', scope: 'identify', state })
  return c.redirect(`https://discord.com/oauth2/authorize?${q}`)
})

app.get('/callback', async (c) => {
  const { code, state } = c.req.query()
  if (!code || !state || state !== getCookie(c, 'state')) return c.redirect('/')
  const token = await fetch('https://discord.com/api/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: c.env.DISCORD_CLIENT_ID, client_secret: c.env.DISCORD_CLIENT_SECRET,
      grant_type: 'authorization_code', code, redirect_uri: redirectUri(c),
    }),
  })
  if (!token.ok) return c.text('Discord 登入失敗', 502)
  const { access_token } = await token.json<{ access_token: string }>()
  const me = await fetch('https://discord.com/api/users/@me', { headers: { Authorization: `Bearer ${access_token}` } })
  if (!me.ok) return c.text('Discord 登入失敗', 502)
  const { id } = await me.json<{ id: string }>()
  // 到期時間寫進簽章內容，舊 cookie 被複製也會失效
  await setSignedCookie(c, 'session', `${id}.${Date.now() + 30 * 864e5}`, c.env.SESSION_SECRET, { ...cookie, maxAge: 30 * 86400 })
  deleteCookie(c, 'state', cookie)
  const next = getCookie(c, 'next')
  deleteCookie(c, 'next', cookie)
  return c.redirect(next?.startsWith('/api/tool/authorize?') ? next : '/')
})

async function sessionUser(c: Context<App>) {
  const raw = await getSignedCookie(c, c.env.SESSION_SECRET, 'session')
  const [user, expires] = raw ? raw.split('.') : []
  return user && Number(expires) >= Date.now() ? user : null
}

const sha256 = async (s: string) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('')

// 匯出工具登入：瀏覽器同意後，把一次性代碼送回本機
const authParams = (c: Context) => {
  const { port = '', state = '', challenge = '' } = c.req.query()
  return /^\d{4,5}$/.test(port) && Number(port) <= 65535 && /^[0-9a-f]{32}$/.test(state) && /^[0-9a-f]{64}$/.test(challenge) ? { port, state, challenge } : null
}

app.get('/tool/authorize', async (c) => {
  if (!authParams(c)) return c.text('bad request', 400)
  const url = new URL(c.req.url)
  if (!(await sessionUser(c))) {
    setCookie(c, 'next', url.pathname + url.search, { ...cookie, maxAge: 600 })
    return c.redirect('/api/login')
  }
  c.header('X-Frame-Options', 'DENY')
  return c.html(`<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>授權匯出工具｜破幕紀錄分析</title>
<style>
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;padding:20px;background:linear-gradient(135deg,#1a1a2e,#16213e);color:#fff;font-family:"Noto Sans TC","Microsoft JhengHei",sans-serif;text-align:center}
main{width:min(440px,100%);padding:32px;border-radius:20px;background:rgba(255,255,255,.06);border:1px solid rgba(255,255,255,.12)}
h1{margin:0 0 4px;font-size:28px;color:#ff9f55}h2{margin:24px 0 8px;font-size:18px}p,small{color:#a8dadc;line-height:1.7}
ul{text-align:left;line-height:2;padding:12px 16px;list-style:none;border-radius:12px;background:rgba(255,255,255,.05)}
button{width:100%;padding:12px;border:0;border-radius:10px;font-size:16px;font-weight:700;color:#fff;cursor:pointer;background:linear-gradient(135deg,#667eea,#764ba2)}
</style>
<main><h1>破幕紀錄分析</h1><small>非官方工具 · Unofficial</small>
<h2>讓匯出工具上傳到你的帳號？<br>Allow the export tool to upload?</h2>
<ul><li>✅ 可以：新增抽卡紀錄 · Add pull records</li><li>❌ 不行：讀取或刪除資料 · Read or delete</li></ul>
<form method="post"><button>允許 · Allow</button></form>
<p><small>可隨時在網站按「撤銷工具授權」取消。<br>如果不是你剛剛在工具上按的，請直接關閉此頁。<br>Close this page if you did not start this.</small></p></main>`)
})

app.post('/tool/authorize', async (c) => {
  const p = authParams(c)
  const user = await sessionUser(c)
  if (!p || !user) return c.text('bad request', 400)
  const code = crypto.randomUUID()
  await c.env.DB.prepare('INSERT INTO tool_codes (code, user_id, challenge, expires) VALUES (?, ?, ?, ?)')
    .bind(code, user, p.challenge, Date.now() + 60_000).run()
  return c.redirect(`http://127.0.0.1:${p.port}/cb?code=${code}&state=${p.state}`)
})

app.post('/tool/token', async (c) => {
  const { code, verifier } = await c.req.json<{ code: string; verifier: string }>()
  const row = await c.env.DB.prepare('DELETE FROM tool_codes WHERE code = ? RETURNING user_id, challenge, expires')
    .bind(String(code)).first<{ user_id: string; challenge: string; expires: number }>()
  if (!row || row.expires < Date.now() || row.challenge !== (await sha256(String(verifier)))) return c.json({ error: 'login' }, 401)
  const token = crypto.randomUUID() + crypto.randomUUID()
  await c.env.DB.prepare('INSERT INTO tool_tokens (hash, user_id) VALUES (?, ?)').bind(await sha256(token), row.user_id).run()
  return c.json({ token })
})

app.post('/tool/import', async (c) => {
  const token = c.req.header('Authorization')?.replace('Bearer ', '') ?? ''
  const row = await c.env.DB.prepare('SELECT user_id FROM tool_tokens WHERE hash = ?').bind(await sha256(token)).first<{ user_id: string }>()
  if (!row) return c.json({ error: 'login' }, 401)
  return importPulls(c, row.user_id)
})

app.use(async (c, next) => {
  const user = await sessionUser(c)
  if (!user) return c.json({ error: 'login' }, 401)
  c.set('user', user)
  await next()
})

app.post('/logout', (c) => {
  deleteCookie(c, 'session', cookie)
  return c.body(null, 204)
})

app.get('/uids', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT uid, COUNT(*) AS total, SUM(level >= 3) AS five, MAX(date) AS latest FROM pulls WHERE user_id = ? GROUP BY uid ORDER BY latest DESC',
  ).bind(c.get('user')).all()
  return c.json(results)
})

app.get('/pulls/:uid', async (c) => {
  const { results } = await c.env.DB.prepare(
    'SELECT pool_id, date, item_type, item_name, level FROM pulls WHERE user_id = ? AND uid = ? ORDER BY date, ord DESC',
  ).bind(c.get('user'), c.req.param('uid')).all()
  return c.json(results)
})

app.delete('/tool/tokens', async (c) => {
  await c.env.DB.prepare('DELETE FROM tool_tokens WHERE user_id = ?').bind(c.get('user')).run()
  return c.body(null, 204)
})

app.post('/import', (c) => importPulls(c, c.get('user')))

async function importPulls(c: Context<App>, user: string) {
  const text = await c.req.text()
  if (text.length > 2_000_000) return c.json({ error: '檔案太大' }, 413)
  let rows: unknown[][] = []
  let uid = ''
  try {
    const file = JSON.parse(text)
    uid = String(file.uid)
    if (file.game !== 'silver-palace' || !String(file.schema_version).startsWith('1.') || !/^\d{1,20}$/.test(uid)) throw 0
    for (const pool of file.pools) {
      const seen: Record<string, number> = {}
      for (const r of pool.records) {
        const date = String(r.date)
        const ord = seen[date] ?? 0
        seen[date] = ord + 1
        const row = [Number(pool.pool_id), date, ord, String(r.item_type_name), String(r.item_name), Number(r.level), Number(r.occ)]
        if (!row.every((v) => typeof v === 'string' ? v.length <= 40 : Number.isInteger(v))) throw 0
        rows.push(row)
      }
    }
    if (rows.length > 10_000) throw 0
  } catch {
    return c.json({ error: '不是有效的匯出 JSON' }, 400)
  }
  // 一次用 json_each 寫入整批，避開 D1 的查詢次數與參數上限
  const pick = [0, 1, 2, 3, 4, 5, 6].map((i) => `value->>${i}`).join(', ')
  const result = await c.env.DB.prepare(
    `INSERT OR IGNORE INTO pulls (user_id, uid, pool_id, date, ord, item_type, item_name, level, occ)
     SELECT ?1, ?2, ${pick} FROM json_each(?3)`,
  ).bind(user, uid, JSON.stringify(rows)).run()
  return c.json({ uid, total: rows.length, added: result.meta.changes })
}

app.delete('/pulls/:uid', async (c) => {
  // 一併撤銷工具授權，避免工具再把紀錄傳回來
  await c.env.DB.batch([
    c.env.DB.prepare('DELETE FROM pulls WHERE user_id = ? AND uid = ?').bind(c.get('user'), c.req.param('uid')),
    c.env.DB.prepare('DELETE FROM tool_tokens WHERE user_id = ?').bind(c.get('user')),
    c.env.DB.prepare('DELETE FROM tool_codes WHERE user_id = ?').bind(c.get('user')),
  ])
  return c.body(null, 204)
})

// Google Search Console 驗證檔。靜態資源會把 .html 轉址，所以由 Worker 直接回應
const root = new Hono()
root.get('/google8f0bca85fcb48f84.html', (c) => c.text('google-site-verification: google8f0bca85fcb48f84.html'))
root.route('/', app)

export default root
