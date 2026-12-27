import { useState } from 'react'
import icons from './icons.json'

const BASE = 'https://raw.githubusercontent.com/Argent-evidence/evidence/main/'

/** 圖片由外部 repo 載入；沒有對照或載入失敗時顯示名稱第一個字。 */
export function Icon({ name }: { name: string }) {
  const [failed, setFailed] = useState(false)
  const path = (icons as Record<string, string>)[name]
  if (!path || failed) return <span className="inline-grid size-14 shrink-0 place-items-center rounded-lg bg-night text-xl font-bold">{name[0]}</span>
  return <img src={BASE + path} alt="" loading="lazy" onError={() => setFailed(true)} className="size-14 shrink-0 rounded-lg bg-night object-cover" />
}

export const RARITY: Record<number, string> = { 0: '三星', 1: '四星', 2: '四星 UP', 3: '五星', 4: '限定五星' }

// 限定五星檔期（官方公告整理，需手動更新）。end 省略代表尚未公布。
const BANNERS: { name: string; start: string; end?: string }[] = [
  { name: '灰姑娘', start: '2026-12-14', end: '2027-01-04' },
  { name: '紅薔薇', start: '2027-01-04', end: '2027-01-25' },
  { name: '絆生', start: '2027-01-25' },
]

const DAY = 864e5

export function status(name: string, now = Date.now()) {
  const runs = BANNERS.filter((b) => b.name === name)
  const at = (d: string) => Date.parse(d + 'T12:00:00+08:00')
  if (runs.some((b) => now >= at(b.start) && (!b.end || now < at(b.end)))) return 'UP 中'
  const next = runs.find((b) => now < at(b.start))
  const ends = runs.flatMap((b) => (b.end && at(b.end) <= now ? [at(b.end)] : []))
  if (next) return `${next.start} 登場`
  return ends.length ? `距上次 UP ${Math.floor((now - Math.max(...ends)) / DAY)} 天` : '—'
}

export function Reruns() {
  return (
    <section className="rounded-2xl border border-line bg-panel p-4">
      <h2 className="mb-3 text-sm font-bold text-dim">限定五星檔期</h2>
      <ul className="flex flex-wrap gap-6">
        {[...new Set(BANNERS.map((b) => b.name))].map((name) => (
          <li key={name} className="flex items-center gap-2">
            <Icon name={name} />
            <div><div className="font-bold">{name}</div><div className={'text-sm ' + (status(name) === 'UP 中' ? 'font-bold text-gold' : 'text-dim')}>{status(name)}</div></div>
          </li>
        ))}
      </ul>
    </section>
  )
}
