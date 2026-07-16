import { create } from 'zustand'

export type ThemePreference = 'light' | 'dark' | 'system'

interface UiState {
  theme: ThemePreference
  resolvedTheme: 'light' | 'dark'
  setTheme: (theme: ThemePreference) => void
}

const media = window.matchMedia('(prefers-color-scheme: dark)')

function resolve(pref: ThemePreference): 'light' | 'dark' {
  return pref === 'system' ? (media.matches ? 'dark' : 'light') : pref
}

function apply(resolved: 'light' | 'dark'): void {
  document.documentElement.classList.toggle('dark', resolved === 'dark')
}

// URL override (?theme=light|dark) — used by dev tooling/screenshot runs
const urlTheme = new URLSearchParams(window.location.search).get('theme') as ThemePreference | null
const stored =
  (urlTheme === 'light' || urlTheme === 'dark' ? urlTheme : null) ??
  (localStorage.getItem('theme') as ThemePreference | null) ??
  'system'
apply(resolve(stored))

export const useUiStore = create<UiState>((set, get) => {
  media.addEventListener('change', () => {
    if (get().theme === 'system') {
      const resolved = resolve('system')
      apply(resolved)
      set({ resolvedTheme: resolved })
    }
  })

  return {
    theme: stored,
    resolvedTheme: resolve(stored),
    setTheme: (theme) => {
      localStorage.setItem('theme', theme)
      const resolved = resolve(theme)
      apply(resolved)
      set({ theme, resolvedTheme: resolved })
    }
  }
})
