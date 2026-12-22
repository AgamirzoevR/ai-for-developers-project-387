import { screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { client } from '@/api/client'
import { renderAt } from './renderAt'

afterEach(() => {
  vi.restoreAllMocks()
})

describe('страница записи без типов встреч', () => {
  it('показывает пустое состояние и ведёт на страницу владельца', async () => {
    vi.spyOn(client, 'get').mockResolvedValue({ data: [] } as never)
    const user = userEvent.setup()

    renderAt('/book')

    expect(
      await screen.findByRole('heading', { name: 'Пока нет типов встреч' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Владелец ещё не создал ни одного типа встречи. Загляните позже.'),
    ).toBeInTheDocument()

    const ownerLink = screen.getByRole('link', { name: 'Создать тип встречи' })
    expect(ownerLink).toHaveAttribute('href', '/owner')
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/')

    await user.click(ownerLink)

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Страница владельца' }),
    ).toBeInTheDocument()
  })
})
