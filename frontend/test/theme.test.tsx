import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderAt } from './renderAt'

type SystemPreferences = {
  prefersDark?: boolean
  reducedMotion?: boolean
}

function mockMatchMedia({ prefersDark = false, reducedMotion = false }: SystemPreferences = {}) {
  const matchMedia = vi.fn((query: string) => ({
    matches:
      query === '(prefers-color-scheme: dark)'
        ? prefersDark
        : query === '(prefers-reduced-motion: reduce)'
          ? reducedMotion
          : false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }))

  vi.stubGlobal('matchMedia', matchMedia)
  return matchMedia
}

beforeEach(() => {
  window.localStorage.clear()
  document.documentElement.classList.remove('dark')
})

afterEach(() => {
  vi.unstubAllGlobals()
  Reflect.deleteProperty(document, 'startViewTransition')
})

describe('тема на границе браузера', () => {
  it('без сохранённого выбора берёт тёмную тему из prefers-color-scheme', () => {
    mockMatchMedia({ prefersDark: true })

    renderAt('/')

    expect(document.documentElement).toHaveClass('dark')
    expect(
      screen.getByRole('button', { name: 'Включить светлую тему' }),
    ).toBeInTheDocument()
  })

  it('без сохранённого выбора оставляет светлую тему, если prefers-color-scheme светлый', () => {
    mockMatchMedia({ prefersDark: false })

    renderAt('/')

    expect(document.documentElement).not.toHaveClass('dark')
    expect(
      screen.getByRole('button', { name: 'Включить тёмную тему' }),
    ).toBeInTheDocument()
  })

  it('сохранённый выбор важнее системной темы', () => {
    mockMatchMedia({ prefersDark: true })
    window.localStorage.setItem('theme', 'light')

    renderAt('/')

    expect(document.documentElement).not.toHaveClass('dark')
    expect(
      screen.getByRole('button', { name: 'Включить тёмную тему' }),
    ).toBeInTheDocument()
  })

  it('сохранённая тёмная тема важнее светлой системной', () => {
    mockMatchMedia({ prefersDark: false })
    window.localStorage.setItem('theme', 'dark')

    renderAt('/')

    expect(document.documentElement).toHaveClass('dark')
    expect(
      screen.getByRole('button', { name: 'Включить светлую тему' }),
    ).toBeInTheDocument()
  })

  it('кнопка переключает класс, имя кнопки и сохраняет выбор в localStorage', async () => {
    const user = userEvent.setup()
    const startViewTransition = vi.fn((update: () => void) => {
      update()
    })
    Object.defineProperty(document, 'startViewTransition', {
      configurable: true,
      writable: true,
      value: startViewTransition,
    })
    mockMatchMedia({ prefersDark: false })

    renderAt('/')

    await user.click(screen.getByRole('button', { name: 'Включить тёмную тему' }))

    expect(document.documentElement).toHaveClass('dark')
    expect(
      screen.getByRole('button', { name: 'Включить светлую тему' }),
    ).toBeInTheDocument()
    expect(window.localStorage.getItem('theme')).toBe('dark')
    expect(startViewTransition).toHaveBeenCalledTimes(1)

    await user.click(screen.getByRole('button', { name: 'Включить светлую тему' }))

    expect(document.documentElement).not.toHaveClass('dark')
    expect(
      screen.getByRole('button', { name: 'Включить тёмную тему' }),
    ).toBeInTheDocument()
    expect(window.localStorage.getItem('theme')).toBe('light')
    expect(startViewTransition).toHaveBeenCalledTimes(2)
  })

  it.each(['/', '/book', '/unknown'])(
    'кнопка темы есть в шапке на адресе %s',
    (path) => {
      mockMatchMedia({ prefersDark: false })

      renderAt(path)

      const header = screen.getByRole('banner')
      expect(
        within(header).getByRole('button', { name: 'Включить тёмную тему' }),
      ).toBeInTheDocument()
    },
  )
})
