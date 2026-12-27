import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { analyze, POOLS, type Pull } from './stats'
import { Icon, RARITY, Reruns } from './game'
import './style.css'

const btn = 'cursor-pointer rounded border border-line px-4 py-2 text-sm hover:border-gold'
const card = 'rounded-2xl border border-line bg-panel'

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch('/api' + path, init)
  const body = res.status === 204 ? null : await res.json()
  if (!res.ok) throw new Error((body as { error: string }).error)
  return body as T
}

function App() {
  const [uids, setUids] = useState<string[] | null>()
  const [uid, setUid] = useState('')
  const [pulls, setPulls] = useState<Pull[]>([])
  const [tab, setTab] = useState(0)
  const [msg, setMsg] = useState('')

  const fail = (e: Error) => (e.message === 'login' ? setUids(null) : setMsg(e.message))
  const load = (select?: string) =>
    api<string[]>('/uids').then(async (list) => {
      const next = select ?? list[0] ?? ''
      setUids(list)
      setUid(next)
      setPulls(next ? await api<Pull[]>('/pulls/' + next) : [])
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

  if (uids === undefined) return <p className="p-8">{msg || '讀取中…'}</p>
  if (uids === null)
    return (
      <main className="grid min-h-screen place-items-center p-6 text-center">
        <div className={card + ' max-w-md p-10'}>
          <h1 className="text-3xl font-black text-gold">破幕紀錄分析</h1>
          <p className="my-4 text-dim">匯入抽卡紀錄，查看各卡池已墊抽數與五星歷史。</p>
          <a className={btn + ' inline-block bg-[#5865f2] text-white'} href="/api/login">用 Discord 登入</a>
        </div>
      </main>
    )

  // 一律以五星計算
  const all = POOLS.map(([id, name]) => ({ id, name, ...analyze(pulls.filter((p) => p.pool_id === id), 3) }))
  const five = all.flatMap((p) => p.hits)
  const per = (ids: number[]) => {
    const list = all.filter((p) => ids.includes(p.id))
    const hits = list.reduce((n, p) => n + p.hits.length, 0)
    return hits ? (list.reduce((n, p) => n + p.total - p.since, 0) / hits).toFixed(1) : '—'
  }
  const limited = all.filter((p) => LIMITED.includes(p.id)).flatMap((p) => p.hits)
  const stats = [
    ['總抽數', pulls.length],
    ['五星總數', five.length],
    ['平均每個五星', per(POOLS.map(([id]) => id))],
    ['限定角色每金', per([2001])],
    ['限定動機每金', per([3001])],
    ['限定池不歪', limited.length ? `${Math.round((limited.filter((h) => h.level === 4).length / limited.length) * 100)}%` : '—'],
  ]
  const shown = all.filter((p) => TABS[tab][1].includes(p.id))

  return (
    <main className="mx-auto max-w-3xl px-4 py-10">
      <header className="flex flex-wrap items-center gap-3">
        <div className="mr-auto">
          <h1 className="text-2xl font-bold">破幕紀錄分析</h1>
          {uid && <p className="mt-1 text-sm text-dim">UID {uid}</p>}
        </div>
        {uids.length > 1 && (
          <select className={btn + ' bg-panel'} value={uid} onChange={(e) => void load(e.target.value)}>
            {uids.map((u) => <option key={u} value={u}>UID {u}</option>)}
          </select>
        )}
        <label className={btn}>
          匯入 JSON
          <input type="file" accept=".json" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <button className={btn} onClick={() => api('/logout', { method: 'POST' }).then(() => setUids(null))}>登出</button>
      </header>
      {msg && <p className="mt-4 text-sm text-gold" role="status">{msg}</p>}

      {!uid ? (
        <p className="mt-16 text-center text-dim">還沒有資料。按「匯入 JSON」，選匯出工具產生的檔案。</p>
      ) : (
        <>
          <dl className="mt-10 grid grid-cols-2 gap-x-6 gap-y-8 border-y border-line py-8 sm:grid-cols-3">
            {stats.map(([k, v]) => (
              <div key={k}>
                <dt className="text-sm text-dim">{k}</dt>
                <dd className="mt-2 text-2xl font-bold">{v}</dd>
              </div>
            ))}
          </dl>

          <h2 className="mt-12 text-lg font-bold">抽卡紀錄</h2>
          <nav className="mt-4 flex gap-6 overflow-x-auto border-b border-line">
            {TABS.map(([name], i) => (
              <button key={name} onClick={() => setTab(i)} className={'-mb-px cursor-pointer border-b-2 pb-3 whitespace-nowrap ' + (i === tab ? 'border-gold text-gold' : 'border-transparent text-dim')}>{name}</button>
            ))}
          </nav>

          {shown.map((p) => (
            <section key={p.id} className="mt-8">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-bold">{p.name}</h3>
                <p className="text-sm text-dim">共計 {p.total} 抽｜已墊 {p.since} 抽</p>
              </div>
              {p.total === 0 ? (
                <p className="mt-4 text-sm text-dim">沒有紀錄。</p>
              ) : (
                <ul className="mt-4 space-y-3">
                  {p.since > 0 && <Bar pulls={p.since} label={`${p.since} 墊`} />}
                  {p.hits.map((h, i) => (
                    <Bar key={i} name={h.item_name} pulls={h.after} label={`${h.after} 抽`} date={h.date} off={LIMITED.includes(p.id) && h.level === 3} />
                  ))}
                </ul>
              )}
            </section>
          ))}

          <div className="mt-14"><Reruns /></div>
          <button
            className="mt-8 cursor-pointer text-sm text-hot underline"
            onClick={() => confirm(`刪除 UID ${uid} 的所有紀錄？`) && api('/pulls/' + uid, { method: 'DELETE' }).then(() => load()).catch(fail)}
          >
            刪除這個 UID 的資料
          </button>
        </>
      )}
      <p className="mt-12 text-center text-xs text-dim">非官方網站。遊戲美術版權屬於其權利人；圖片來源：Argent-evidence/evidence。</p>
    </main>
  )
}

const LIMITED = [2001, 3001]
const TABS: [string, number[]][] = [['限時劇目', [2001]], ['限時獨白', [3001]], ['固定卡池', [1001, 1002]], ['首演劇目', [4001]]]

/** 一列五星紀錄；沒有 name 代表目前已墊。長度以 80 抽為滿格。 */
function Bar({ name, pulls, label, date, off }: { name?: string; pulls: number; label: string; date?: string; off?: boolean }) {
  const color = pulls <= 50 ? 'bg-good' : pulls <= 70 ? 'bg-warn' : 'bg-hot'
  return (
    <li className="flex items-center gap-4" title={name && `${name}・${date}`}>
      {name ? <Icon name={name} /> : <span className="grid size-12 shrink-0 place-items-center rounded-full bg-panel text-dim">?</span>}
      <div className="flex-1">
        <div className={'rounded px-3 py-1.5 text-sm font-bold whitespace-nowrap text-white ' + color + (name ? '' : ' opacity-60')} style={{ width: `${Math.max(12, Math.min(100, (pulls / 80) * 100))}%` }}>
          {label}
        </div>
      </div>
      <span className="w-8 text-center">{off && <span className="rounded border border-hot px-1 text-sm text-hot">歪</span>}</span>
    </li>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
