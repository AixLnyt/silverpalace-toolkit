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
  const [pool, setPool] = useState(2001)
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

  // 一律以五星計算；已墊與每金不受顯示篩選影響
  const all = POOLS.map(([id, name]) => ({ id, name, ...analyze(pulls.filter((p) => p.pool_id === id), 3) }))
  const five = all.flatMap((p) => p.hits)
  const per = (ids: number[]) => {
    const list = all.filter((p) => ids.includes(p.id))
    const hits = list.reduce((n, p) => n + p.hits.length, 0)
    return hits ? (list.reduce((n, p) => n + p.total - p.since, 0) / hits).toFixed(1) : '—'
  }
  const average = per(POOLS.map(([id]) => id))
  const limited = all.filter((p) => LIMITED.includes(p.id)).flatMap((p) => p.hits)
  const winRate = limited.length ? `${((limited.filter((h) => h.level === 4).length / limited.length) * 100).toFixed(0)}%` : '—'
  const title = !five.length ? '蓄力中' : Number(average) <= 45 ? '歐氣滿滿大歐皇' : Number(average) <= 60 ? '小有歐氣' : Number(average) <= 72 ? '平平穩穩' : '非氣纏身'
  const owned = [...new Set(five.map((h) => h.item_name))].map((name) => ({
    name,
    level: five.find((h) => h.item_name === name)!.level,
    count: five.filter((h) => h.item_name === name).length,
  })).sort((a, b) => b.level - a.level)
  const latest = [...five].sort((a, b) => b.date.localeCompare(a.date))[0]
  const current = all.find((p) => p.id === pool)!

  return (
    <main className="mx-auto max-w-2xl space-y-4 p-3 sm:py-8">
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-black text-gold">破幕紀錄分析</h1>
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
      {msg && <p className="text-center text-sm text-gold" role="status">{msg}</p>}

      {!uid ? (
        <p className={card + ' p-10 text-center text-dim'}>還沒有資料。按「匯入 JSON」，選匯出工具產生的檔案。</p>
      ) : (
        <>
          <section className={card + ' overflow-hidden bg-linear-to-br from-glow to-panel'}>
            <div className="relative p-5">
              {five.length > 0 && (
                <div className="absolute top-12 right-5 scale-125 text-center text-xs text-gold">
                  <div className="rounded-lg border-2 border-gold">
                    <Icon key={latest.item_name} name={latest.item_name} />
                  </div>
                  最新五星
                </div>
              )}
              <p className="text-sm text-dim">UID {uid}・你的抽卡歐氣為</p>
              <p className="my-2 text-4xl font-black text-gold">{title}</p>
              {[['總抽卡數', pulls.length, '抽'], ['平均出金', average, '抽'], ['五星總數', five.length, '金']].map(([k, v, unit]) => (
                <p key={k} className="text-dim">{k} <b className="text-2xl font-black text-gold">{v}</b> {unit}</p>
              ))}
            </div>
            <dl className="grid grid-cols-3 border-t border-line bg-night/40 py-3 text-center">
              {[['限定池不歪', winRate], ['限定角色每金', per([2001])], ['限定動機每金', per([3001])]].map(([k, v]) => (
                <div key={k}>
                  <dd className="text-3xl font-black text-gold">{v}</dd>
                  <dt className="text-xs text-dim">{k}</dt>
                </div>
              ))}
            </dl>
          </section>

          <section className={card + ' p-4'}>
            <h2 className="mb-3">共獲得限定五星 <b className="text-xl text-gold">{five.filter((h) => h.level === 4).length}</b> 個，常駐五星 <b className="text-xl text-gold">{five.filter((h) => h.level === 3).length}</b> 個</h2>
            <ul className="flex flex-wrap gap-2">
              {owned.map((o) => (
                <li key={o.name} title={`${o.name}・${RARITY[o.level]}`} className={'relative rounded-lg border-2 ' + (o.level === 4 ? 'border-gold' : 'border-line')}>
                  <Icon name={o.name} />
                  {o.count > 1 && <span className="absolute -top-1 -right-1 rounded bg-night px-1 text-xs font-bold">{o.count}</span>}
                </li>
              ))}
            </ul>
          </section>

          <section className={card}>
            <nav className="flex overflow-x-auto border-b border-line px-2">
              {all.map((p) => (
                <button key={p.id} onClick={() => setPool(p.id)} className={'cursor-pointer border-b-4 px-3 py-3 whitespace-nowrap ' + (p.id === pool ? 'border-gold font-bold text-gold' : 'border-transparent text-dim')}>{p.name}</button>
              ))}
            </nav>
            <p className="flex justify-between px-4 pt-3 text-sm text-dim">
              <span>共 {current.total} 抽・{current.hits.length} 金</span>
              <span>平均 {per([pool])}</span>
            </p>
            <ul className="space-y-2 p-4">
              <Bar pulls={current.since} label={`已墊 ${current.since} 抽`} />
              {current.hits.map((h, i) => (
                <Bar key={i} name={h.item_name} pulls={h.after} label={`${h.after} 抽`} date={h.date} off={LIMITED.includes(pool) && h.level === 3} />
              ))}
            </ul>
          </section>

          <Reruns />
          <button
            className="cursor-pointer text-sm text-hot underline"
            onClick={() => confirm(`刪除 UID ${uid} 的所有紀錄？`) && api('/pulls/' + uid, { method: 'DELETE' }).then(() => load()).catch(fail)}
          >
            刪除這個 UID 的資料
          </button>
        </>
      )}
      <p className="text-center text-xs text-dim">非官方網站。遊戲美術版權屬於其權利人；圖片來源：Argent-evidence/evidence。</p>
    </main>
  )
}

const LIMITED = [2001, 3001]

/** 一條五星紀錄；沒有 name 代表目前已墊。顏色：50 抽內綠、75 抽內黃、其餘紅。 */
function Bar({ name, pulls, label, date, off }: { name?: string; pulls: number; label: string; date?: string; off?: boolean }) {
  const color = pulls <= 50 ? 'bg-good' : pulls <= 75 ? 'bg-warn' : 'bg-hot'
  return (
    <li className="flex items-center gap-3" title={name && `${name}・${date}`}>
      {name ? <Icon name={name} /> : <span className="grid size-14 shrink-0 place-items-center rounded-lg bg-night text-2xl font-black text-dim">?</span>}
      <div className="flex-1">
        <div className={'stripes rounded-md px-2 py-1.5 font-black whitespace-nowrap text-white ' + color} style={{ width: `${Math.max(2, Math.min(100, pulls))}%` }}>
          <span className="drop-shadow-md">{label}</span>
        </div>
      </div>
      {off && <span className="grid size-9 -rotate-12 place-items-center rounded-full border-2 border-hot font-black text-hot">歪</span>}
    </li>
  )
}

createRoot(document.getElementById('root')!).render(<App />)
