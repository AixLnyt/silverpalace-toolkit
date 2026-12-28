import { useState } from 'react'
import icons from './icons.json'
import { t } from './i18n'

const BASE = 'https://raw.githubusercontent.com/Argent-evidence/evidence/main/'

/** 圖片由外部 repo 載入；沒有對照或載入失敗時顯示名稱第一個字。 */
export function Icon({ name }: { name: string }) {
  const [failed, setFailed] = useState(false)
  const path = (icons as Record<string, string>)[name]
  if (!path || failed) return <span className="avatar">{name[0]}</span>
  return <img src={BASE + path} alt={name} loading="lazy" onError={() => setFailed(true)} className={path.startsWith('motive/') ? 'avatar wide' : 'avatar'} />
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
  if (runs.some((b) => now >= at(b.start) && (!b.end || now < at(b.end)))) return t('UP 中', 'On now')
  const next = runs.find((b) => now < at(b.start))
  const ends = runs.flatMap((b) => (b.end && at(b.end) <= now ? [at(b.end)] : []))
  if (next) return t(`${next.start} 登場`, `Starts ${next.start}`)
  return ends.length ? t(`距上次 UP ${Math.floor((now - Math.max(...ends)) / DAY)} 天`, `${Math.floor((now - Math.max(...ends)) / DAY)} days since last UP`) : '—'
}

export function Reruns() {
  return (
    <div className="section">
      <div className="section-title">{t('限定五星檔期', 'Limited 5-star schedule')}</div>
      <ul className="reruns">
        {[...new Set(BANNERS.map((b) => b.name))].map((name) => (
          <li key={name}>
            <Icon name={name} />
            <div><b>{name}</b><div className={status(name) === t('UP 中', 'On now') ? 'on' : 'pool-stats'}>{status(name)}</div></div>
          </li>
        ))}
      </ul>
    </div>
  )
}
