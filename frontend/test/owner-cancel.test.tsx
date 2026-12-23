import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { client } from '@/api/client'
import type { Reservation } from '@/api/generated'
import { renderAt } from './renderAt'

afterEach(() => {
  vi.restoreAllMocks()
})

function makeReservation(id: string, title: string, guestName: string): Reservation {
  return {
    id,
    meetingType: { id: `type-${id}`, title },
    start: '2027-01-10T10:00:00.000Z',
    end: '2027-01-10T10:30:00.000Z',
    guest: {
      name: guestName,
      email: `${id}@example.com`,
      comment: '',
    },
  }
}

function mockReservations(reservations: Reservation[]) {
  vi.spyOn(client, 'get').mockResolvedValue({ data: reservations } as never)
  const deleteSpy = vi
    .spyOn(client, 'delete')
    .mockResolvedValue({ data: {}, response: { status: 204 } } as never)
  return { deleteSpy }
}

async function findCard(guestName: string): Promise<HTMLElement> {
  const card = (await screen.findByText(guestName)).closest('li')
  if (!card) {
    throw new Error(`Карточка гостя ${guestName} не найдена`)
  }
  return card
}

describe('отмена предстоящей встречи на Странице владельца', () => {
  it('показывает кнопку отмены в каждой карточке и закрывает подтверждение по «Нет» без запроса', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('first', 'Первая встреча', 'Анна'),
      makeReservation('second', 'Вторая встреча', 'Борис'),
    ])

    renderAt('/owner')

    const firstCard = await findCard('Анна')
    const secondCard = await findCard('Борис')

    expect(
      within(firstCard).getByRole('button', { name: 'Отменить встречу' }),
    ).toBeInTheDocument()
    expect(
      within(secondCard).getByRole('button', { name: 'Отменить встречу' }),
    ).toBeInTheDocument()

    await user.click(within(firstCard).getByRole('button', { name: 'Отменить встречу' }))

    expect(within(firstCard).getByRole('button', { name: 'Да, отменить' })).toBeInTheDocument()
    expect(within(firstCard).getByRole('button', { name: 'Нет' })).toBeInTheDocument()

    await user.click(within(firstCard).getByRole('button', { name: 'Нет' }))

    expect(
      within(firstCard).queryByRole('button', { name: 'Да, отменить' }),
    ).not.toBeInTheDocument()
    expect(
      within(firstCard).getByRole('button', { name: 'Отменить встречу' }),
    ).toBeInTheDocument()
    expect(within(secondCard).getByText('Борис')).toBeInTheDocument()
    expect(deleteSpy).not.toHaveBeenCalled()
  })

  it('держит подтверждение открытым только в одной карточке одновременно', async () => {
    const user = userEvent.setup()
    mockReservations([
      makeReservation('first', 'Первая встреча', 'Анна'),
      makeReservation('second', 'Вторая встреча', 'Борис'),
    ])

    renderAt('/owner')

    const firstCard = await findCard('Анна')
    const secondCard = await findCard('Борис')

    await user.click(within(firstCard).getByRole('button', { name: 'Отменить встречу' }))
    expect(within(firstCard).getByRole('button', { name: 'Да, отменить' })).toBeInTheDocument()

    await user.click(within(secondCard).getByRole('button', { name: 'Отменить встречу' }))

    expect(
      within(firstCard).queryByRole('button', { name: 'Да, отменить' }),
    ).not.toBeInTheDocument()
    expect(
      within(firstCard).getByRole('button', { name: 'Отменить встречу' }),
    ).toBeInTheDocument()
    expect(
      within(secondCard).getByRole('button', { name: 'Да, отменить' }),
    ).toBeInTheDocument()
  })

  it('по «Да, отменить» удаляет только выбранную карточку без повторной загрузки', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('first', 'Первая встреча', 'Анна'),
      makeReservation('second', 'Вторая встреча', 'Борис'),
    ])
    const getSpy = vi.mocked(client.get)

    renderAt('/owner')

    const firstCard = await findCard('Анна')
    await user.click(within(firstCard).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(firstCard).getByRole('button', { name: 'Да, отменить' }))

    expect(deleteSpy).toHaveBeenCalledTimes(1)
    expect(deleteSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        url: '/api/reservations/{id}',
        path: { id: 'first' },
      }),
    )
    expect(screen.queryByText('Анна')).not.toBeInTheDocument()
    expect(screen.getByText('Борис')).toBeInTheDocument()
    expect(getSpy).toHaveBeenCalledTimes(1)
  })

  it('после отмены последней встречи показывает существующее пустое состояние', async () => {
    const user = userEvent.setup()
    mockReservations([makeReservation('only', 'Единственная встреча', 'Анна')])

    renderAt('/owner')

    const card = await findCard('Анна')
    await user.click(within(card).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(card).getByRole('button', { name: 'Да, отменить' }))

    expect(
      screen.getByRole('heading', { name: 'Пока нет предстоящих встреч' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText('Когда гость запишется на звонок, встреча появится здесь.'),
    ).toBeInTheDocument()
  })

  it('блокирует кнопки на время запроса и не отправляет повторную отмену', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('first', 'Первая встреча', 'Анна'),
      makeReservation('second', 'Вторая встреча', 'Борис'),
    ])
    let resolveDelete: (value: unknown) => void = () => undefined
    deleteSpy.mockReturnValue(
      new Promise((resolve) => {
        resolveDelete = resolve
      }) as never,
    )

    renderAt('/owner')

    const firstCard = await findCard('Анна')
    const secondCard = await findCard('Борис')
    await user.click(within(firstCard).getByRole('button', { name: 'Отменить встречу' }))

    const confirmButton = within(firstCard).getByRole('button', { name: 'Да, отменить' })
    const cancelButton = within(firstCard).getByRole('button', { name: 'Нет' })
    await user.click(confirmButton)

    await waitFor(() => expect(deleteSpy).toHaveBeenCalledTimes(1))
    expect(confirmButton).toBeDisabled()
    expect(cancelButton).toBeDisabled()
    expect(
      within(secondCard).getByRole('button', { name: 'Отменить встречу' }),
    ).toBeDisabled()

    await user.click(confirmButton)
    expect(deleteSpy).toHaveBeenCalledTimes(1)

    resolveDelete({ data: {}, response: { status: 204 } })

    await waitFor(() => expect(screen.queryByText('Анна')).not.toBeInTheDocument())
    expect(screen.getByText('Борис')).toBeInTheDocument()
  })

  it('при ошибке 404 оставляет карточку, показывает alert и снова разрешает действия', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('missing', 'Пропавшая встреча', 'Анна'),
    ])
    deleteSpy.mockResolvedValue({
      error: {
        code: 'RESERVATION_NOT_FOUND',
        message: 'Reservation not found',
      },
      response: { status: 404 },
    } as never)

    renderAt('/owner')

    const card = await findCard('Анна')
    await user.click(within(card).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(card).getByRole('button', { name: 'Да, отменить' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Не удалось отменить встречу: запись не найдена.')
    expect(screen.getByText('Анна')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Да, отменить' })).toBeEnabled()
    expect(within(card).getByRole('button', { name: 'Нет' })).toBeEnabled()
    expect(deleteSpy).toHaveBeenCalledTimes(1)
  })

  it('при ошибке 409 оставляет карточку и объясняет, что встреча уже началась или прошла', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('past', 'Прошедшая встреча', 'Анна'),
    ])
    deleteSpy.mockResolvedValue({
      error: {
        code: 'RESERVATION_NOT_UPCOMING',
        message: 'Reservation is not upcoming',
      },
      response: { status: 409 },
    } as never)

    renderAt('/owner')

    const card = await findCard('Анна')
    await user.click(within(card).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(card).getByRole('button', { name: 'Да, отменить' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      'Не удалось отменить встречу: встреча уже началась или прошла.',
    )
    expect(screen.getByText('Анна')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Да, отменить' })).toBeEnabled()
  })

  it('при сетевой ошибке оставляет карточку и показывает понятное сообщение без деталей сети', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('network', 'Встреча', 'Анна'),
    ])
    deleteSpy.mockResolvedValue({
      error: new TypeError('Failed to fetch'),
      response: undefined,
    } as never)

    renderAt('/owner')

    const card = await findCard('Анна')
    await user.click(within(card).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(card).getByRole('button', { name: 'Да, отменить' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      'Не удалось отменить встречу. Проверьте соединение и попробуйте ещё раз.',
    )
    expect(alert).not.toHaveTextContent('Failed to fetch')
    expect(screen.getByText('Анна')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Да, отменить' })).toBeEnabled()
  })

  it('при отклонённом запросе оставляет карточку и показывает понятное сообщение', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('rejected', 'Встреча', 'Анна'),
    ])
    deleteSpy.mockRejectedValue(new Error('Network failure'))

    renderAt('/owner')

    const card = await findCard('Анна')
    await user.click(within(card).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(card).getByRole('button', { name: 'Да, отменить' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      'Не удалось отменить встречу. Проверьте соединение и попробуйте ещё раз.',
    )
    expect(alert).not.toHaveTextContent('Network failure')
    expect(screen.getByText('Анна')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Да, отменить' })).toBeEnabled()
  })

  it('показывает сообщение сервера при прочих ошибках и использует запасной текст без него', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('server', 'Встреча', 'Анна'),
    ])
    deleteSpy.mockResolvedValueOnce({
      error: { message: 'Сервер временно недоступен' },
      response: { status: 500 },
    } as never)
    deleteSpy.mockResolvedValueOnce({
      error: {},
      response: { status: 500 },
    } as never)

    renderAt('/owner')

    const card = await findCard('Анна')
    await user.click(within(card).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(card).getByRole('button', { name: 'Да, отменить' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Сервер временно недоступен',
    )

    await user.click(within(card).getByRole('button', { name: 'Да, отменить' }))

    await waitFor(() =>
      expect(screen.getByRole('alert')).toHaveTextContent(
        'Не удалось отменить встречу. Проверьте соединение и попробуйте ещё раз.',
      ),
    )
    expect(screen.getByText('Анна')).toBeInTheDocument()
  })

  it('после успешной отмены убирает сообщение предыдущей ошибки', async () => {
    const user = userEvent.setup()
    const { deleteSpy } = mockReservations([
      makeReservation('first', 'Первая встреча', 'Анна'),
      makeReservation('second', 'Вторая встреча', 'Борис'),
    ])
    deleteSpy
      .mockResolvedValueOnce({
        error: { code: 'RESERVATION_NOT_FOUND', message: 'Not found' },
        response: { status: 404 },
      } as never)
      .mockResolvedValueOnce({ data: {}, response: { status: 204 } } as never)

    renderAt('/owner')

    const firstCard = await findCard('Анна')
    await user.click(within(firstCard).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(firstCard).getByRole('button', { name: 'Да, отменить' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()

    const secondCard = await findCard('Борис')
    await user.click(within(secondCard).getByRole('button', { name: 'Отменить встречу' }))
    await user.click(within(secondCard).getByRole('button', { name: 'Да, отменить' }))

    await waitFor(() =>
      expect(screen.queryByRole('alert')).not.toBeInTheDocument(),
    )
    expect(screen.getByText('Анна')).toBeInTheDocument()
    expect(screen.queryByText('Борис')).not.toBeInTheDocument()
  })

  it('кнопка «Обновить» перезагружает список предстоящих встреч', async () => {
    const user = userEvent.setup()
    const getSpy = vi
      .spyOn(client, 'get')
      .mockResolvedValueOnce({
        data: [makeReservation('first', 'Первая встреча', 'Анна')],
      } as never)
      .mockResolvedValueOnce({
        data: [
          makeReservation('first', 'Первая встреча', 'Анна'),
          makeReservation('second', 'Вторая встреча', 'Борис'),
        ],
      } as never)
    vi.spyOn(client, 'delete').mockResolvedValue({} as never)

    renderAt('/owner')

    expect(await screen.findByText('Анна')).toBeInTheDocument()
    expect(screen.queryByText('Борис')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Обновить' }))

    expect(await screen.findByText('Борис')).toBeInTheDocument()
    expect(screen.getByText('Анна')).toBeInTheDocument()
    expect(getSpy).toHaveBeenCalledTimes(2)
  })
})
