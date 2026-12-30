import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { analyze, POOLS, type Pull } from './stats'
import { Icon, Reruns } from './game'
import { lang, setLang, t } from './i18n'
import './style.css'

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch('/api' + path, init)
  const body = res.status === 204 ? null : await res.json()
  if (!res.ok) throw new Error((body as { error: string }).error)
  return body as T
}

type Account = { uid: string; total: number; five: number; latest: string }

function App() {
  const [uids, setUids] = useState<Account[] | null>()
  const [uid, setUid] = useState('')
  const [pulls, setPulls] = useState<Pull[]>([])
  const [tab, setTab] = useState(0)
  const [msg, setMsg] = useState('')

  const [, setShown] = useState(lang)
  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-Hant' : 'en'
    document.title = t('白銀之城 抽卡紀錄分析｜破幕紀錄分析', 'Silver Palace Gacha Record Analysis')
  })
  const toggle = (
    <button className="button plain" onClick={() => { const next = lang === 'zh' ? 'en' : 'zh'; setLang(next); setShown(next); setMsg('') }}>
      {lang === 'zh' ? 'English' : '中文'}
    </button>
  )

  // 伺服器的錯誤訊息是中文
  const errors: Record<string, string> = { '檔案太大': 'File is too large', '不是有效的匯出 JSON': 'Not a valid export JSON' }
  const fail = (e: Error) => (e.message === 'login' ? setUids(null) : setMsg(t(e.message, errors[e.message] ?? e.message)))
  // uid 為空字串代表在總覽頁
  const load = (select = '') =>
    api<Account[]>('/uids').then(async (list) => {
      setUids(list)
      setPulls(select ? await api<Pull[]>('/pulls/' + select) : [])
      setUid(select)
    }).catch(fail)
  useEffect(() => { void load() }, [])

  async function upload(file?: File) {
    if (!file) return
    setMsg(t('上傳中…', 'Uploading…'))
    try {
      const r = await api<{ uid: string; total: number; added: number }>('/import', { method: 'POST', body: await file.text() })
      setMsg(t(`讀到 ${r.total} 筆，新增 ${r.added} 筆`, `Read ${r.total} records, added ${r.added}`))
      await load(r.uid)
    } catch (e) {
      fail(e as Error)
    }
  }

  if (uids === undefined) return <p className="empty">{msg || t('讀取中…', 'Loading…')}</p>
  if (uids === null)
    return (
      <div className="container">
        <div className="header">
          <h1>{t('破幕紀錄分析', 'Gacha Record Analysis')}</h1>
          <p className="uid">{t('白銀之城（Silver Palace）非官方工具：匯入抽卡紀錄，查看保底、已墊抽數與五星歷史', 'Unofficial Silver Palace tool: import your pull records to see pity count and 5-star history')}</p>
          <div className="actions"><a className="button" href="/api/login">{t('用 Discord 登入', 'Sign in with Discord')}</a>{toggle}</div>
        </div>
      </div>
    )

  const importButton = (
    <label className="button">
      {t('匯入 JSON', 'Import JSON')}
      <input type="file" accept=".json" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
    </label>
  )
  const logout = <button className="button plain" onClick={() => api('/logout', { method: 'POST' }).then(() => setUids(null))}>{t('登出', 'Sign out')}</button>

  if (!uid)
    return (
      <div className="container">
        <div className="header">
          <h1>{t('破幕紀錄分析', 'Gacha Record Analysis')}</h1>
          <div className="uid">{t('選擇帳號，或匯入新的紀錄', 'Choose an account, or import new records')}</div>
          <div className="actions">{importButton}{logout}{toggle}
            <button className="button plain" onClick={() => api('/tool/tokens', { method: 'DELETE' }).then(() => setMsg(t('已撤銷所有匯出工具的上傳權限', 'All export tools signed out'))).catch(fail)}>{t('撤銷工具授權', 'Revoke tools')}</button></div>
          {msg && <p className="msg" role="status">{msg}</p>}
        </div>
        {uids.length === 0 ? (
          <div className="section empty">{t('還沒有資料。按「匯入 JSON」，選匯出工具產生的檔案。', 'No data yet. Press “Import JSON” and pick the file made by the export tool.')}</div>
        ) : (
          <div className="accounts">
            {uids.map((a) => (
              <button className="stat-card account" key={a.uid} onClick={() => { setMsg(''); setTab(0); void load(a.uid) }}>
                <span className="stat-value">UID {a.uid}</span>
                <span className="stat-label">{t(`共 ${a.total} 抽｜五星 ${a.five} 金`, `${a.total} pulls｜${a.five} five-star`)}</span>
                <span className="stat-label">{t('最後一抽', 'Last pull')} {a.latest.slice(0, 10)}</span>
              </button>
            ))}
          </div>
        )}
        <Reruns />
        <p className="footer">{t('非官方網站。遊戲美術版權屬於其權利人；圖片來源：Argent-evidence/evidence。', 'Unofficial site. Game art belongs to its owners. Images: Argent-evidence/evidence.')} <a href="/privacy.html">{t('隱私說明', 'Privacy')}</a></p>
      </div>
    )

  const all = POOLS.map(([id, name]) => ({ id, name, ...analyze(pulls.filter((p) => p.pool_id === id), 3) }))
  const of = (ids: number[]) => all.filter((p) => ids.includes(p.id))
  const hits = (ids: number[]) => of(ids).flatMap((p) => p.hits)
  const spent = (ids: number[]) => of(ids).reduce((n, p) => n + p.total - p.since, 0)
  const per = (n: number, d: number) => (d ? `${(n / d).toFixed(1)}${t('抽', ' pulls')}` : '—')
  const ids = all.map((p) => p.id)
  const rate = (id: number) => {
    const h = hits([id])
    return h.length ? `${((h.filter((x) => x.level === 4).length / h.length) * 100).toFixed(1)}%` : '—'
  }
  const up = (id: number) => per(spent([id]), hits([id]).filter((h) => h.level === 4).length)
  const stats: [string, string | number, string][] = [
    [t('總抽卡數', 'Total pulls'), `${pulls.length}${t('抽', ' pulls')}`, t('所有卡池的抽卡次數加總', 'Pulls across all banners')],
    [t('五星總數', '5-stars'), `${hits(ids).length}${t('金', '')}`, t('所有卡池抽到的五星數', '5-stars from all banners')],
    [t('平均每金', 'Avg per 5-star'), per(spent(ids), hits(ids).length), t('抽到五星所花的抽數 ÷ 五星數（不含已墊）', 'Pulls spent on 5-stars ÷ 5-stars (excludes current pity)')],
    [t('動機平均花費', 'Avg per motive'), per(spent(MOTIVE), hits(MOTIVE).length), t('限時獨白＋固定獨白（不含已墊）', 'Limited + standard motive banners (excludes current pity)')],
    [t('角色不歪機率', 'Character win rate'), rate(2001), t('限時劇目的限定五星 ÷ 全部五星', 'Limited 5-stars ÷ all 5-stars, limited character banner')],
    [t('每UP角色需幾抽', 'Pulls per UP character'), up(2001), t('限時劇目花費抽數 ÷ 限定五星數', 'Pulls spent ÷ limited 5-stars, limited character banner')],
    [t('動機不歪機率', 'Motive win rate'), rate(3001), t('限時獨白的限定五星 ÷ 全部五星', 'Limited 5-stars ÷ all 5-stars, limited motive banner')],
    [t('每UP動機需幾抽', 'Pulls per UP motive'), up(3001), t('限時獨白花費抽數 ÷ 限定五星數', 'Pulls spent ÷ limited 5-stars, limited motive banner')],
  ]

  return (
    <div className="container">
      <div className="header">
        <h1>{t('破幕紀錄分析', 'Gacha Record Analysis')}</h1>
        <div className="uid">UID: {uid}</div>
        <div className="actions">
          <button className="button plain" onClick={() => { setMsg(''); void load() }}>{t('← 返回總覽', '← Overview')}</button>
          {importButton}
          {logout}
          {toggle}
        </div>
        {msg && <p className="msg" role="status">{msg}</p>}
      </div>

          <div className="stats-grid">
            {stats.map(([label, value, tip]) => (
              <div className="stat-card" key={label}>
                <div className="stat-label">{label}<span className="tip" tabIndex={0}>?<span>{tip}</span></span></div>
                <div className="stat-value">{value}</div>
              </div>
            ))}
          </div>
          <div className="stat-card wide">{t('共獲得限定五星', 'Limited 5-stars:')} {hits(ids).filter((h) => h.level === 4).length}{t(' 個，常駐五星', ', standard 5-stars:')} {hits(ids).filter((h) => h.level === 3).length}{t(' 個', '')}</div>

          <div className="section">
            <div className="section-title">{t('抽卡記錄', 'Pull history')}</div>
            <div className="tabs">
              {TABS.map(([, ids], i) => (
                <button key={i} className={i === tab ? 'tab active' : 'tab'} onClick={() => setTab(i)}>{poolName(ids[0])}</button>
              ))}
            </div>
            {of(TABS[tab][1]).map((p) => (
              <div className="pool-section" key={p.id}>
                <div className="pool-header">
                  <span>{poolName(p.id)}</span>
                  <span className="pool-stats">
                    {t(`共計 ${p.total} 抽 | 已墊 ${p.since} 抽`, `${p.total} pulls | pity ${p.since}`)}
                    {(p.id === 2001 || p.id === 3001) && ` | ${t('限定保底', 'limited guarantee')} ${analyze(pulls.filter((x) => x.pool_id === p.id), 4).since}/${PITY[p.id] ?? 80}`}
                  </span>
                </div>
                <div className="pity-chart">
                  {p.total === 0 && <p className="empty">{t('沒有紀錄', 'No records')}</p>}
                  {p.since > 0 && <Bar wide={MOTIVE.includes(p.id)} max={PITY[p.id] ?? 80} pulls={p.since} label={t(`${p.since}墊`, `${p.since} pity`)} />}
                  {p.hits.map((h, i) => (
                    <Bar key={i} wide={MOTIVE.includes(p.id)} max={PITY[p.id] ?? 80} name={h.item_name} date={h.date} pulls={h.after} label={t(`${h.after}抽`, `${h.after} pulls`)} off={(p.id === 2001 || p.id === 3001) && h.level === 3} />
                  ))}
                </div>
              </div>
            ))}
          </div>

          <Reruns />
          <button className="delete" onClick={() => confirm(t(`刪除 UID ${uid} 的所有紀錄？匯出工具的授權也會一併撤銷。`, `Delete all records of UID ${uid}? Export tools will also be signed out.`)) && api('/pulls/' + uid, { method: 'DELETE' }).then(() => load()).catch(fail)}>
            {t('刪除這個 UID 的資料', 'Delete this UID’s data')}
          </button>
      <p className="footer">{t('非官方網站。遊戲美術版權屬於其權利人；圖片來源：Argent-evidence/evidence。', 'Unofficial site. Game art belongs to its owners. Images: Argent-evidence/evidence.')} <a href="/privacy.html">{t('隱私說明', 'Privacy')}</a></p>
    </div>
  )
}

const MOTIVE = [3001, 1002] // 獨白卡池抽的是動機，圖片是寬的
const TABS: [string, number[]][] = [['限時劇目', [2001]], ['限時獨白', [3001]], ['固定劇目', [1001]], ['固定獨白', [1002]], ['首演劇目', [4001]]]

const poolName = (id: number) => ({
  2001: t('限時劇目', 'Limited Character'),
  3001: t('限時獨白', 'Limited Motive'),
  1001: t('固定劇目', 'Standard Character'),
  1002: t('固定獨白', 'Standard Motive'),
  4001: t('首演劇目', 'Debut'),
})[id] ?? String(id)

// 保底抽數；沒列出的卡池為 80
const PITY: Record<number, number> = { 2001: 100, 4001: 50 }

/** 一列五星紀錄；沒有 name 代表目前已墊。max 是滿格抽數；1-59 綠、60-69 橘、70 以上紅。 */
function Bar({ name, date, pulls, label, off, wide, max }: { max: number; wide?: boolean; name?: string; date?: string; pulls: number; label: string; off?: boolean }) {
  const color = pulls < 60 ? 'green' : pulls < 70 ? 'yellow' : 'red'
  return (
    <div className="pity-item" title={name && `${name}・${date}`}>
      {name ? <Icon name={name} /> : <div className={wide ? 'avatar wide' : 'avatar'}>?</div>}
      <div className="track">
        <div className={`pity-bar ${color}${name ? '' : ' pending'}`} style={{ width: `${Math.min(100, (pulls / max) * 100)}%` }}>{label}</div>
      </div>
      {off && <span className="up-badge">{t('歪', 'Lost')}</span>}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
