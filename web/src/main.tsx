import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { analyze, POOLS, type Pull } from './stats'
import { Icon, RARITY, Reruns } from './game'
import './style.css'

const btn = 'cursor-pointer rounded-lg border border-line px-4 py-2 font-bold hover:brightness-125'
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
  const [min, setMin] = useState(3)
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

  const all = POOLS.map(([id, name]) => ({ id, name, ...analyze(pulls.filter((p) => p.pool_id === id), min) }))
  const five = POOLS.flatMap(([id]) => analyze(pulls.filter((p) => p.pool_id === id), 3).hits)
  const spent = POOLS.reduce((n, [id]) => {
    const a = analyze(pulls.filter((p) => p.pool_id === id), 3)
    return n + a.total - a.since
  }, 0)
  const summary = [
    ['總抽數', pulls.length],
    ['五星總數', five.length],
    ['限定五星', five.filter((h) => h.level === 4).length],
    ['平均每個五星', five.length ? (spent / five.length).toFixed(1) : '—'],
  ]

  return (
    <main className="mx-auto max-w-5xl p-4 sm:p-8">
      <header className={card + ' flex flex-wrap items-center gap-3 p-5'}>
        <div className="mr-auto">
          <h1 className="text-2xl font-black text-gold">破幕紀錄分析</h1>
          <p className="text-sm text-dim">{uid ? `UID ${uid}` : '尚未匯入資料'}</p>
        </div>
        {uids.length > 1 && (
          <select className={btn + ' bg-panel'} value={uid} onChange={(e) => void load(e.target.value)}>
            {uids.map((u) => <option key={u} value={u}>UID {u}</option>)}
          </select>
        )}
        <label className={btn + ' bg-gold text-night'}>
          匯入 JSON
          <input type="file" accept=".json" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = '' }} />
        </label>
        <button className={btn} onClick={() => api('/logout', { method: 'POST' }).then(() => setUids(null))}>登出</button>
      </header>
      <p className="min-h-8 py-1 text-center text-sm text-gold" role="status">{msg}</p>

      <Reruns />

      {!uid ? (
        <p className={card + ' mt-4 p-10 text-center text-dim'}>還沒有資料。按右上角「匯入 JSON」，選匯出工具產生的檔案。</p>
      ) : (
        <>
          <dl className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {summary.map(([k, v]) => (
              <div key={k} className={card + ' p-4'}>
                <dt className="text-sm text-dim">{k}</dt>
                <dd className="text-3xl font-black">{v}</dd>
              </div>
            ))}
          </dl>

          <div className="mt-6 mb-3 flex justify-end gap-2 text-sm">
            {[[3, '只看五星'], [1, '含四星']].map(([v, label]) => (
              <button key={v} aria-pressed={min === v} onClick={() => setMin(v as number)} className={btn + (min === v ? ' bg-gold text-night' : '')}>{label}</button>
            ))}
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            {all.filter((p) => p.total > 0).map((p) => {
              const since = analyze(pulls.filter((x) => x.pool_id === p.id), 3).since
              return (
                <section key={p.id} className={card + ' p-5'}>
                  <div className="flex items-end justify-between">
                    <div>
                      <h2 className="text-lg font-bold">{p.name}</h2>
                      <p className="text-sm text-dim">共 {p.total} 抽</p>
                    </div>
                    <p className="text-right text-sm text-dim">已墊<br /><b className="text-4xl font-black text-gold">{since}</b></p>
                  </div>
                  {p.hits.length === 0 ? (
                    <p className="mt-4 text-sm text-dim">這個卡池還沒抽到。</p>
                  ) : (
                    <ul className="mt-4 flex flex-wrap gap-3">
                      {p.hits.map((h, i) => (
                        <li key={i} className="w-16 text-center text-xs" title={`${RARITY[h.level]}・${h.date}`}>
                          <div className={'relative mx-auto w-fit rounded-xl border-2 ' + (h.level >= 3 ? 'border-gold' : 'border-violet')}>
                            <Icon name={h.item_name} />
                            <span className="absolute -right-2 -bottom-2 rounded-full bg-night px-1.5 font-bold text-gold">{h.after}</span>
                          </div>
                          <span className="mt-2 block truncate">{h.item_name}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              )
            })}
          </div>
          <button
            className="mt-8 cursor-pointer text-sm text-hot underline"
            onClick={() => confirm(`刪除 UID ${uid} 的所有紀錄？`) && api('/pulls/' + uid, { method: 'DELETE' }).then(() => load()).catch(fail)}
          >
            刪除這個 UID 的資料
          </button>
        </>
      )}
      <p className="mt-6 text-center text-xs text-dim">非官方網站。遊戲美術版權屬於其權利人；圖片來源：Argent-evidence/evidence。</p>
    </main>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
