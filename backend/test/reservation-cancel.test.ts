import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMeetingType } from './helpers/fixtures.js'
import { startTestApp, type TestApp } from './helpers/http.js'
import {
  expectOpenApiResponse,
  loadProjectOpenApiDocument,
} from './helpers/openapi.js'

const createReservationOperation = { method: 'POST', path: '/api/reservations' } as const
const listReservationsOperation = { method: 'GET', path: '/api/reservations' } as const

const defaultGuest = {
  name: 'Анна Петрова',
  email: 'anna@example.com',
  comment: 'Нужно обсудить сроки проекта',
}

const conflictBody = {
  code: 'RESERVATION_CONFLICT',
  message: 'Это время уже занято. Выберите другое время.',
}

function deleteReservationOperation(id: string) {
  return { method: 'DELETE', path: `/api/reservations/${id}` } as const
}

function getSlotsOperation(id: string) {
  return { method: 'GET', path: `/api/meeting-types/${id}/slots` } as const
}

interface SlotsBody {
  days: Array<{ date: string; slots: Array<{ start: string; end: string }> }>
}

async function getSlots(api: TestApp, meetingTypeId = 'consultation-60') {
  const response = await api.request<SlotsBody>(
    `/api/meeting-types/${meetingTypeId}/slots`,
  )
  expect(response.status).toBe(200)
  expectOpenApiResponse(response, getSlotsOperation(meetingTypeId))
  return response.body
}

function daySlots(slots: SlotsBody, date: string) {
  return slots.days.find((day) => day.date === date)?.slots ?? []
}

async function createReservation(
  api: TestApp,
  options: {
    meetingTypeId?: string
    start: string
    guest?: { name: string; email: string; comment?: string }
  },
) {
  const response = await api.request<{
    id: string
    meetingType: { id: string; title: string }
    start: string
    end: string
    guest: { name: string; email: string; comment: string }
  }>('/api/reservations', {
    method: 'POST',
    json: {
      meetingTypeId: options.meetingTypeId ?? 'consultation-60',
      start: options.start,
      guest: options.guest ?? defaultGuest,
    },
  })
  expect(response.status).toBe(201)
  expectOpenApiResponse(response, createReservationOperation)
  return response.body
}

describe('DELETE /api/reservations/{id}', () => {
  let api: TestApp
  let currentNow: Date

  beforeEach(async () => {
    currentNow = new Date('2026-12-21T05:00:00Z')
    api = await startTestApp({ now: () => currentNow })
  })

  afterEach(async () => {
    await api.close()
  })

  it('отменяет Предстоящую встречу: 204 без тела и Запись пропадает из GET /api/reservations', async () => {
    await createMeetingType(api)
    const reservation = await createReservation(api, {
      start: '2026-12-21T06:00:00Z',
    })

    const response = await api.request(
      `/api/reservations/${reservation.id}`,
      { method: 'DELETE' },
    )

    expect(response.status).toBe(204)
    expect(response.body).toBeUndefined()
    expectOpenApiResponse(response, deleteReservationOperation(reservation.id))

    const list = await api.request<Array<{ id: string }>>('/api/reservations')
    expect(list.status).toBe(200)
    expect(list.body).toEqual([])
    expectOpenApiResponse(list, listReservationsOperation)
  })

  it('освобождает Слот: он снова появляется в GET slots и его можно занять новым POST', async () => {
    await createMeetingType(api)
    const reservation = await createReservation(api, {
      start: '2026-12-21T06:00:00Z',
    })

    const beforeCancel = await getSlots(api)
    expect(daySlots(beforeCancel, '2026-12-21')).not.toContainEqual({
      start: '2026-12-21T06:00:00Z',
      end: '2026-12-21T07:00:00Z',
    })

    const cancelResponse = await api.request(
      `/api/reservations/${reservation.id}`,
      { method: 'DELETE' },
    )
    expect(cancelResponse.status).toBe(204)
    expect(cancelResponse.body).toBeUndefined()
    expectOpenApiResponse(cancelResponse, deleteReservationOperation(reservation.id))

    const afterCancel = await getSlots(api)
    expect(daySlots(afterCancel, '2026-12-21')).toContainEqual({
      start: '2026-12-21T06:00:00Z',
      end: '2026-12-21T07:00:00Z',
    })

    const rebooked = await createReservation(api, {
      start: '2026-12-21T06:00:00Z',
      guest: { name: 'Иван Иванов', email: 'ivan@example.com' },
    })
    expect(rebooked.id).not.toBe(reservation.id)
    expect(rebooked.start).toBe('2026-12-21T06:00:00Z')

    const list = await api.request<Array<{ id: string }>>('/api/reservations')
    expect(list.status).toBe(200)
    expect(list.body.map((item) => item.id)).toEqual([rebooked.id])
    expectOpenApiResponse(list, listReservationsOperation)
  })

  it('возвращает 404 RESERVATION_NOT_FOUND для несуществующего id', async () => {
    const response = await api.request('/api/reservations/missing-reservation', {
      method: 'DELETE',
    })

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual({
      code: 'RESERVATION_NOT_FOUND',
      message: 'Запись не найдена',
    })
    expect(response.body).not.toHaveProperty('fieldErrors')
    expectOpenApiResponse(response, deleteReservationOperation('missing-reservation'))
  })

  it('возвращает 404 RESERVATION_NOT_FOUND при повторной отмене той же Записи', async () => {
    await createMeetingType(api)
    const reservation = await createReservation(api, {
      start: '2026-12-21T06:00:00Z',
    })

    const first = await api.request(`/api/reservations/${reservation.id}`, {
      method: 'DELETE',
    })
    expect(first.status).toBe(204)
    expectOpenApiResponse(first, deleteReservationOperation(reservation.id))

    const second = await api.request(`/api/reservations/${reservation.id}`, {
      method: 'DELETE',
    })
    expect(second.status).toBe(404)
    expect(second.headers.get('content-type')).toContain('application/json')
    expect(second.body).toEqual({
      code: 'RESERVATION_NOT_FOUND',
      message: 'Запись не найдена',
    })
    expect(second.body).not.toHaveProperty('fieldErrors')
    expectOpenApiResponse(second, deleteReservationOperation(reservation.id))

    const list = await api.request<Array<{ id: string }>>('/api/reservations')
    expect(list.status).toBe(200)
    expect(list.body).toEqual([])
    expectOpenApiResponse(list, listReservationsOperation)
  })

  it.each([
    {
      label: 'прошедшая встреча (start < end <= now)',
      now: '2026-12-21T07:30:00Z',
    },
    {
      label: 'идущая встреча (start < now < end)',
      now: '2026-12-21T06:30:00Z',
    },
    {
      label: 'начало равно now (start == now)',
      now: '2026-12-21T06:00:00Z',
    },
  ])(
    'возвращает 409 RESERVATION_NOT_UPCOMING: $label; Запись и Слоты не меняются',
    async ({ now }) => {
      await createMeetingType(api)
      const reservation = await createReservation(api, {
        start: '2026-12-21T06:00:00Z',
      })
      currentNow = new Date(now)

      const slotsBefore = await getSlots(api)
      const response = await api.request(
        `/api/reservations/${reservation.id}`,
        { method: 'DELETE' },
      )

      expect(response.status).toBe(409)
      expect(response.headers.get('content-type')).toContain('application/json')
      expect(response.body).toEqual({
        code: 'RESERVATION_NOT_UPCOMING',
        message: 'Отменить можно только предстоящую встречу',
      })
      expect(response.body).not.toHaveProperty('fieldErrors')
      expectOpenApiResponse(response, deleteReservationOperation(reservation.id))

      const slotsAfter = await getSlots(api)
      expect(slotsAfter).toEqual(slotsBefore)

      const repeated = await api.request(
        `/api/reservations/${reservation.id}`,
        { method: 'DELETE' },
      )
      expect(repeated.status).toBe(409)
      expect(repeated.body).toEqual({
        code: 'RESERVATION_NOT_UPCOMING',
        message: 'Отменить можно только предстоящую встречу',
      })
      expectOpenApiResponse(repeated, deleteReservationOperation(reservation.id))

      currentNow = new Date('2026-12-21T05:00:00Z')
      const list = await api.request<Array<{ id: string }>>('/api/reservations')
      expect(list.status).toBe(200)
      expect(list.body.map((item) => item.id)).toEqual([reservation.id])
      expectOpenApiResponse(list, listReservationsOperation)

      const slotsRestoredClock = await getSlots(api)
      expect(daySlots(slotsRestoredClock, '2026-12-21')).not.toContainEqual({
        start: '2026-12-21T06:00:00Z',
        end: '2026-12-21T07:00:00Z',
      })
    },
  )

  it('не освобождает соседние и примыкающие Записи, а Конфликт на занятое время сохраняется', async () => {
    await createMeetingType(api)
    const before = await createReservation(api, {
      start: '2026-12-21T06:00:00Z',
      guest: { name: 'Гость 1', email: 'guest1@example.com' },
    })
    const target = await createReservation(api, {
      start: '2026-12-21T07:00:00Z',
      guest: { name: 'Гость 2', email: 'guest2@example.com' },
    })
    const after = await createReservation(api, {
      start: '2026-12-21T08:00:00Z',
      guest: { name: 'Гость 3', email: 'guest3@example.com' },
    })

    const cancelResponse = await api.request(
      `/api/reservations/${target.id}`,
      { method: 'DELETE' },
    )
    expect(cancelResponse.status).toBe(204)
    expect(cancelResponse.body).toBeUndefined()
    expectOpenApiResponse(cancelResponse, deleteReservationOperation(target.id))

    const list = await api.request<Array<{ id: string }>>('/api/reservations')
    expect(list.status).toBe(200)
    expect(list.body.map((item) => item.id)).toEqual([before.id, after.id])
    expectOpenApiResponse(list, listReservationsOperation)

    const slots = await getSlots(api)
    const day = daySlots(slots, '2026-12-21')
    expect(day).not.toContainEqual({
      start: '2026-12-21T06:00:00Z',
      end: '2026-12-21T07:00:00Z',
    })
    expect(day).toContainEqual({
      start: '2026-12-21T07:00:00Z',
      end: '2026-12-21T08:00:00Z',
    })
    expect(day).not.toContainEqual({
      start: '2026-12-21T08:00:00Z',
      end: '2026-12-21T09:00:00Z',
    })

    for (const start of ['2026-12-21T06:00:00Z', '2026-12-21T08:00:00Z']) {
      const conflict = await api.request('/api/reservations', {
        method: 'POST',
        json: {
          meetingTypeId: 'consultation-60',
          start,
          guest: { name: 'Новый Гость', email: 'new@example.com' },
        },
      })
      expect(conflict.status).toBe(409)
      expect(conflict.body).toEqual(conflictBody)
      expectOpenApiResponse(conflict, createReservationOperation)
    }

    const rebooked = await createReservation(api, {
      start: '2026-12-21T07:00:00Z',
      guest: { name: 'Новый Гость', email: 'new@example.com' },
    })
    expect(rebooked.id).not.toBe(target.id)

    const finalList = await api.request<Array<{ id: string }>>('/api/reservations')
    expect(finalList.status).toBe(200)
    expect(finalList.body.map((item) => item.id)).toEqual([
      before.id,
      rebooked.id,
      after.id,
    ])
    expectOpenApiResponse(finalList, listReservationsOperation)
  })

  it('при одновременных отменах одной Записи ровно одна возвращает 204, остальные 404', async () => {
    await createMeetingType(api)
    const reservation = await createReservation(api, {
      start: '2026-12-21T06:00:00Z',
    })

    const responses = await Promise.all(
      Array.from({ length: 5 }, () =>
        api.request(`/api/reservations/${reservation.id}`, { method: 'DELETE' }),
      ),
    )

    for (const response of responses) {
      expectOpenApiResponse(response, deleteReservationOperation(reservation.id))
    }
    expect(responses.filter((response) => response.status === 204)).toHaveLength(1)
    const notFound = responses.filter((response) => response.status === 404)
    expect(notFound).toHaveLength(4)
    for (const response of notFound) {
      expect(response.body).toEqual({
        code: 'RESERVATION_NOT_FOUND',
        message: 'Запись не найдена',
      })
    }

    const list = await api.request<Array<{ id: string }>>('/api/reservations')
    expect(list.status).toBe(200)
    expect(list.body).toEqual([])
    expectOpenApiResponse(list, listReservationsOperation)
  })

  it('описывает операцию удаления и коды ответов в сгенерированной OpenAPI-спецификации', () => {
    const document = loadProjectOpenApiDocument()
    const paths = document.paths as Record<string, unknown>
    const reservationPath = paths['/api/reservations/{id}'] as Record<string, unknown>
    const deleteOperation = reservationPath.delete as {
      operationId?: string
      responses?: Record<string, unknown>
    }

    expect(deleteOperation.operationId).toBe('deleteReservation')
    expect(Object.keys(deleteOperation.responses ?? {}).sort()).toEqual([
      '204',
      '404',
      '409',
    ])
    expect(deleteOperation.responses?.['204']).not.toHaveProperty('content')
    expect(deleteOperation.responses?.['404']).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
        },
      },
    })
    expect(deleteOperation.responses?.['409']).toMatchObject({
      content: {
        'application/json': {
          schema: { $ref: '#/components/schemas/ErrorResponse' },
        },
      },
    })
  })
})
