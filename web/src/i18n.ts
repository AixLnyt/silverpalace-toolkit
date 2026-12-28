export type Lang = 'zh' | 'en'

function initial(): Lang {
  try {
    const saved = localStorage.getItem('lang')
    if (saved === 'zh' || saved === 'en') return saved
  } catch { /* 無法讀取時依瀏覽器語言 */ }
  return navigator.language.startsWith('zh') ? 'zh' : 'en'
}

export let lang: Lang = initial()

export function setLang(next: Lang) {
  lang = next
  try { localStorage.setItem('lang', next) } catch { /* 只是不記住選擇 */ }
}

export const t = (zh: string, en: string) => (lang === 'zh' ? zh : en)
