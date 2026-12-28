import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { analyze, POOLS, type Pull } from './stats'
import { Icon, Reruns } from './game'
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

  const fail = (e: Error) => (e.message === 'login' ? setUids(null) : setMsg(e.message))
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
    setMsg('上傳中…')
    try {
      const r = await api<{ uid: string; total: number; added: number }>('/import', { method: 'POST', body: await file.text() })
      setMsg(`讀到 ${r.total} 筆，新增 ${r.added} 筆`)
      await load(r.uid)
    } catch (e) {
      fail(e as Error)
    }
  }

  if (uids === undefined) return <p className="empty">{msg || '讀取中…'}</p>
  if (uids === null)
    return (
      <div className="container">
        <div className="header">
          <h1>破幕紀錄分析</h1>
          <p className="uid">匯入抽卡紀錄，查看已墊抽數與五星歷史</p>
          <a className="button" href="/api/login">用 Discord 登入</a>
        </div>
      </div>
    )

  const importButton = (
    <label className="button">
      匯入 JSON
      <input type="file" accept=".json" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
    </label>
  )
  const logout = <button className="button plain" onClick={() => api('/logout', { method: 'POST' }).then(() => setUids(null))}>登出</button>

  if (!uid)
    return (
      <div className="container">
        <div className="header">
          <h1>破幕紀錄分析</h1>
          <div className="uid">選擇帳號，或匯入新的紀錄</div>
          <div className="actions">{importButton}{logout}</div>
          {msg && <p className="msg" role="status">{msg}</p>}
        </div>
        {uids.length === 0 ? (
          <div className="section empty">還沒有資料。按「匯入 JSON」，選匯出工具產生的檔案。</div>
        ) : (
          <div className="accounts">
            {uids.map((a) => (
              <button className="stat-card account" key={a.uid} onClick={() => { setMsg(''); setTab(0); void load(a.uid) }}>
                <span className="stat-value">UID {a.uid}</span>
                <span className="stat-label">共 {a.total} 抽｜五星 {a.five} 金</span>
                <span className="stat-label">最後一抽 {a.latest.slice(0, 10)}</span>
              </button>
            ))}
          </div>
        )}
        <Reruns />
        <p className="footer">非官方網站。遊戲美術版權屬於其權利人；圖片來源：Argent-evidence/evidence。</p>
      </div>
    )

  const all = POOLS.map(([id, name]) => ({ id, name, ...analyze(pulls.filter((p) => p.pool_id === id), 3) }))
  const of = (ids: number[]) => all.filter((p) => ids.includes(p.id))
  const hits = (ids: number[]) => of(ids).flatMap((p) => p.hits)
  const spent = (ids: number[]) => of(ids).reduce((n, p) => n + p.total - p.since, 0)
  const per = (n: number, d: number) => (d ? `${(n / d).toFixed(1)}抽` : '—')
  const ids = all.map((p) => p.id)
  const rate = (id: number) => {
    const h = hits([id])
    return h.length ? `${((h.filter((x) => x.level === 4).length / h.length) * 100).toFixed(1)}%` : '—'
  }
  const up = (id: number) => per(spent([id]), hits([id]).filter((h) => h.level === 4).length)
  const stats: [string, string | number, string][] = [
    ['總抽卡數', `${pulls.length}抽`, '所有卡池的抽卡次數加總'],
    ['五星總數', `${hits(ids).length}金`, '所有卡池抽到的五星數'],
    ['平均每金', per(spent(ids), hits(ids).length), '抽到五星所花的抽數 ÷ 五星數（不含已墊）'],
    ['動機平均花費', per(spent(MOTIVE), hits(MOTIVE).length), '限時獨白＋固定獨白（不含已墊）'],
    ['角色不歪機率', rate(2001), '限時劇目的限定五星 ÷ 全部五星'],
    ['每UP角色需幾抽', up(2001), '限時劇目花費抽數 ÷ 限定五星數'],
    ['動機不歪機率', rate(3001), '限時獨白的限定五星 ÷ 全部五星'],
    ['每UP動機需幾抽', up(3001), '限時獨白花費抽數 ÷ 限定五星數'],
  ]

  return (
    <div className="container">
      <div className="header">
        <h1>破幕紀錄分析</h1>
        <div className="uid">UID: {uid}</div>
        <div className="actions">
          <button className="button plain" onClick={() => { setMsg(''); void load() }}>← 返回總覽</button>
          {importButton}
          {logout}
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
          <div className="stat-card wide">共獲得限定五星 {hits(ids).filter((h) => h.level === 4).length} 個，常駐五星 {hits(ids).filter((h) => h.level === 3).length} 個</div>

          <div className="section">
            <div className="section-title">抽卡記錄</div>
            <div className="tabs">
              {TABS.map(([name], i) => (
                <button key={name} className={i === tab ? 'tab active' : 'tab'} onClick={() => setTab(i)}>{name}</button>
              ))}
            </div>
            {of(TABS[tab][1]).map((p) => (
              <div className="pool-section" key={p.id}>
                <div className="pool-header">
                  <span>{p.name}</span>
                  <span className="pool-stats">
                    共計 {p.total} 抽 | 已墊 {p.since} 抽
                    {p.id === 2001 && ` | 限定保底 ${analyze(pulls.filter((x) => x.pool_id === 2001), 4).since}/100`}
                  </span>
                </div>
                <div className="pity-chart">
                  {p.total === 0 && <p className="empty">沒有紀錄</p>}
                  {p.since > 0 && <Bar wide={MOTIVE.includes(p.id)} max={p.id === 2001 ? 100 : 80} pulls={p.since} label={`${p.since}墊`} />}
                  {p.hits.map((h, i) => (
                    <Bar key={i} wide={MOTIVE.includes(p.id)} max={p.id === 2001 ? 100 : 80} name={h.item_name} date={h.date} pulls={h.after} label={`${h.after}抽`} off={(p.id === 2001 || p.id === 3001) && h.level === 3} />
                  ))}
                </div>
              </div>
            ))}
          </div>

          <Reruns />
          <button className="delete" onClick={() => confirm(`刪除 UID ${uid} 的所有紀錄？`) && api('/pulls/' + uid, { method: 'DELETE' }).then(() => load()).catch(fail)}>
            刪除這個 UID 的資料
          </button>
      <p className="footer">非官方網站。遊戲美術版權屬於其權利人；圖片來源：Argent-evidence/evidence。</p>
    </div>
  )
}

const MOTIVE = [3001, 1002] // 獨白卡池抽的是動機，圖片是寬的
const TABS: [string, number[]][] = [['限時劇目', [2001]], ['限時獨白', [3001]], ['固定劇目', [1001]], ['固定獨白', [1002]], ['首演劇目', [4001]]]

/** 一列五星紀錄；沒有 name 代表目前已墊。max 是滿格抽數；1-59 綠、60-69 橘、70 以上紅。 */
function Bar({ name, date, pulls, label, off, wide, max }: { max: number; wide?: boolean; name?: string; date?: string; pulls: number; label: string; off?: boolean }) {
  const color = pulls < 60 ? 'green' : pulls < 70 ? 'yellow' : 'red'
  return (
    <div className="pity-item" title={name && `${name}・${date}`}>
      {name ? <Icon name={name} /> : <div className={wide ? 'avatar wide' : 'avatar'}>?</div>}
      <div className="track">
        <div className={`pity-bar ${color}${name ? '' : ' pending'}`} style={{ width: `${Math.min(100, (pulls / max) * 100)}%` }}>{label}</div>
      </div>
      {off && <span className="up-badge">歪</span>}
    </div>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
