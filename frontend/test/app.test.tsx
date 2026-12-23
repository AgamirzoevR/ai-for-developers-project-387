import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { renderAt } from './renderAt'

describe('приложение по адресу', () => {
  it('на главной странице показывает заголовок и подводку', () => {
    renderAt('/')

    expect(
      screen.getByRole('heading', { level: 1, name: 'Запишитесь на звонок без регистрации' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Выберите тип встречи, затем день и свободный слот на ближайшие 14 дней.'),
    ).toBeInTheDocument()
  })

  it('на главной странице перечисляет три шага в нумерованном списке', () => {
    renderAt('/')

    expect(
      screen.getByRole('heading', { level: 2, name: 'Как это работает' }),
    ).toBeInTheDocument()

    const steps = screen.getByRole('list')
    expect(steps.tagName).toBe('OL')
    expect(screen.getAllByRole('listitem')).toHaveLength(3)

    expect(
      screen.getByRole('heading', { level: 3, name: 'Выберите тип встречи' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('В каталоге видны название, описание и длительность каждого типа.'),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('heading', { level: 3, name: 'Выберите день и слот' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Календарь показывает ближайшие 14 дней. Слот длится столько же, сколько выбранный тип встречи.',
      ),
    ).toBeInTheDocument()

    expect(
      screen.getByRole('heading', { level: 3, name: 'Запишитесь' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Регистрация не нужна. Если время уже занято, вы увидите понятное сообщение.',
      ),
    ).toBeInTheDocument()
  })

  it('на главной странице есть ссылки в шапке и на страницу записи, а также заголовок вкладки', () => {
    renderAt('/')

    const header = screen.getByRole('banner')
    expect(within(header).getByRole('link', { name: 'Запись на звонок' })).toHaveAttribute(
      'href',
      '/',
    )

    expect(screen.getByRole('link', { name: 'Записаться на звонок' })).toHaveAttribute(
      'href',
      '/book',
    )
    expect(document.title).toBe('Запись на звонок')
  })

  it('по CTA открывает страницу записи, а ссылка в шапке возвращает на главную', async () => {
    const user = userEvent.setup()
    renderAt('/')

    await user.click(screen.getByRole('link', { name: 'Записаться на звонок' }))

    expect(await screen.findByRole('heading', { level: 1, name: 'Запись' })).toBeInTheDocument()
    expect(
      screen.queryByText(
        'Запись пока недоступна: здесь появится выбор типа встречи, дня и времени.',
      ),
    ).not.toBeInTheDocument()
    expect(document.title).toBe('Запись — Запись на звонок')

    await user.click(
      within(screen.getByRole('banner')).getByRole('link', { name: 'Запись на звонок' }),
    )

    expect(
      screen.getByRole('heading', { level: 1, name: 'Запишитесь на звонок без регистрации' }),
    ).toBeInTheDocument()
    expect(document.title).toBe('Запись на звонок')
  })

  it('на неизвестном адресе показывает страницу не найдена со ссылкой на главную', async () => {
    const user = userEvent.setup()
    renderAt('/unknown')

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Страница не найдена' }),
    ).toBeInTheDocument()
    expect(document.title).toBe('Страница не найдена — Запись на звонок')

    const homeLink = screen.getByRole('link', { name: 'На главную' })
    expect(homeLink).toHaveAttribute('href', '/')

    await user.click(homeLink)
    expect(
      screen.getByRole('heading', { level: 1, name: 'Запишитесь на звонок без регистрации' }),
    ).toBeInTheDocument()
  })

  it('главная страница не запрашивает данные у API', () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)

    try {
      renderAt('/')
      expect(fetchSpy).not.toHaveBeenCalled()
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
