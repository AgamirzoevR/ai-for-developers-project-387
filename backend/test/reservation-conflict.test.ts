import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMeetingType } from './helpers/fixtures.js'
import { startTestApp, type TestApp } from './helpers/http.js'
import { expectOpenApiResponse } from './helpers/openapi.js'

const createReservationOperation = { method: 'POST', path: '/api/reservations' } as const
const listReservationsOperation = { method: 'GET', path: '/api/reservations' } as const

const conflictBody = {
  code: 'RESERVATION_CONFLICT',
  message: 'Это время уже занято. Выберите другое время.',
}

const slotNotAvailableBody = {
  code: 'SLOT_NOT_AVAILABLE',
  message: 'Это время недоступно для записи. Выберите другое время.',
}

const notFoundBody = {
  code: 'MEETING_TYPE_NOT_FOUND',
  message: 'Тип встречи не найден',
}

const fieldMessages = {
  meetingTypeId: 'Укажите id типа встречи',
  start: 'Укажите время начала в формате 2026-12-21T07:00:00Z',
  'guest.name': 'Укажите имя до 100 символов',
  'guest.email': 'Укажите email в формате name@example.com',
  'guest.comment': 'Комментарий должен быть строкой не длиннее 500 символов',
} as const

const defaultGuest = {
  name: 'Анна Петрова',
  email: 'anna@example.com',
  comment: 'Нужно обсудить сроки проекта',
}

const meetingTypes = [
  {
    id: 'consultation-60',
    title: 'Консультация',
    description: 'Разбор задачи',
    durationMinutes: 60,
  },
  {
    id: 'intro-30',
    title: 'Знакомство',
    description: 'Короткий звонок',
    durationMinutes: 30,
  },
  {
    id: 'deep-45',
    title: 'Разбор',
    description: 'Сорок пять минут',
    durationMinutes: 45,
  },
] as const

// 2026-12-21 is a Monday; Europe/Moscow is UTC+3, so 09:00 Moscow = 06:00Z.
function moscowTime(hour: number, minute = 0): string {
  const pad = (value: number) => String(value).padStart(2, '0')
  return `2026-12-21T${pad(hour - 3)}:${pad(minute)}:00Z`
}

function guestWithIndex(index: number) {
  return {
    name: `Гость ${index}`,
    email: `guest${index}@example.com`,
    comment: `Комментарий ${index}`,
  }
}

function reservationBody(
  meetingTypeId: string,
  start: string,
  guest: Record<string, unknown> = defaultGuest,
) {
  return { meetingTypeId, start, guest }
}

async function createAllMeetingTypes(api: TestApp) {
  for (const meetingType of meetingTypes) {
    await createMeetingType(api, meetingType)
  }
}

function postReservation(api: TestApp, body: Record<string, unknown>) {
  return api.request<{ id: string; start?: string }>('/api/reservations', {
    method: 'POST',
    json: body,
  })
}

function expectConflict(response: { status: number; body: unknown }) {
  expect(response.status).toBe(409)
  expect(response.body).toEqual(conflictBody)
  expect(response.body).not.toHaveProperty('fieldErrors')
  expectOpenApiResponse(response, createReservationOperation)
}

async function listReservations(api: TestApp) {
  const response = await api.request<Array<{ id: string; start: string }>>(
    '/api/reservations',
  )
  expect(response.status).toBe(200)
  expectOpenApiResponse(response, listReservationsOperation)
  return response
}

describe('Правило Конфликта при создании Записи', () => {
  let api: TestApp
  let currentNow: Date

  beforeEach(async () => {
    currentNow = new Date('2026-12-21T05:00:00Z')
    api = await startTestApp({ now: () => currentNow })
  })

  afterEach(async () => {
    await api.close()
  })

  it('отклоняет частичное наложение разных Типов встреч: 60 минут 10:00–11:00 и 30 минут 10:30–11:00 с 409 RESERVATION_CONFLICT', async () => {
    await createAllMeetingTypes(api)
    const existing = await postReservation(
      api,
      reservationBody('consultation-60', moscowTime(10)),
    )
    expect(existing.status).toBe(201)
    expectOpenApiResponse(existing, createReservationOperation)

    const response = await postReservation(
      api,
      reservationBody('intro-30', moscowTime(10, 30), {
        name: 'Иван',
        email: 'ivan@example.com',
      }),
    )

    expectConflict(response)
    const list = await listReservations(api)
    expect(list.body).toHaveLength(1)
    expect(list.body[0]?.id).toBe(existing.body.id)
  })

  it.each([
    {
      label: 'примыкание впритык до начала: 30 минут 09:30–10:00 после 60 минут 10:00–11:00',
      existing: { meetingTypeId: 'consultation-60', start: moscowTime(10) },
      incoming: { meetingTypeId: 'intro-30', start: moscowTime(9, 30) },
      expectedStatus: 201,
    },
    {
      label: 'примыкание впритык после окончания: 60 минут 11:00–12:00 после 60 минут 10:00–11:00',
      existing: { meetingTypeId: 'consultation-60', start: moscowTime(10) },
      incoming: { meetingTypeId: 'consultation-60', start: moscowTime(11) },
      expectedStatus: 201,
    },
    {
      label: 'вложение: 60 минут 10:00–11:00 накрывает существующую Запись 30 минут 10:30–11:00',
      existing: { meetingTypeId: 'intro-30', start: moscowTime(10, 30) },
      incoming: { meetingTypeId: 'consultation-60', start: moscowTime(10) },
      expectedStatus: 409,
    },
    {
      label: 'совпадение начала: 30 минут 10:00–10:30 пересекает 60 минут 10:00–11:00',
      existing: { meetingTypeId: 'consultation-60', start: moscowTime(10) },
      incoming: { meetingTypeId: 'intro-30', start: moscowTime(10) },
      expectedStatus: 409,
    },
    {
      label: 'точное совпадение: 60 минут 10:00–11:00 и 60 минут 10:00–11:00',
      existing: { meetingTypeId: 'consultation-60', start: moscowTime(10) },
      incoming: { meetingTypeId: 'consultation-60', start: moscowTime(10) },
      expectedStatus: 409,
    },
    {
      label: 'примыкание впритык разных Типов встреч: 60 минут 11:00–12:00 после 30 минут 10:30–11:00',
      existing: { meetingTypeId: 'intro-30', start: moscowTime(10, 30) },
      incoming: { meetingTypeId: 'consultation-60', start: moscowTime(11) },
      expectedStatus: 201,
    },
    {
      label: 'новая Запись внутри существующей с тем же концом: 30 минут 10:00–10:30 внутри 45 минут 09:45–10:30',
      existing: { meetingTypeId: 'deep-45', start: moscowTime(9, 45) },
      incoming: { meetingTypeId: 'intro-30', start: moscowTime(10) },
      expectedStatus: 409,
    },
    {
      label: 'частичное наложение разных Типов встреч: 45 минут 10:30–11:15 пересекает 60 минут 10:00–11:00',
      existing: { meetingTypeId: 'consultation-60', start: moscowTime(10) },
      incoming: { meetingTypeId: 'deep-45', start: moscowTime(10, 30) },
      expectedStatus: 409,
    },
  ])('случай таблицы: $label', async ({ existing, incoming, expectedStatus }) => {
    await createAllMeetingTypes(api)
    const createdExisting = await postReservation(
      api,
      reservationBody(existing.meetingTypeId, existing.start),
    )
    expect(createdExisting.status).toBe(201)
    expectOpenApiResponse(createdExisting, createReservationOperation)

    const response = await postReservation(
      api,
      reservationBody(incoming.meetingTypeId, incoming.start, {
        name: 'Иван',
        email: 'ivan@example.com',
      }),
    )

    if (expectedStatus === 409) {
      expectConflict(response)
      const list = await listReservations(api)
      expect(list.body).toHaveLength(1)
      expect(list.body[0]?.id).toBe(createdExisting.body.id)
    } else {
      expect(response.status).toBe(201)
      expect(response.headers.get('content-type')).toContain('application/json')
      expect(response.body.start).toBe(incoming.start)
      expectOpenApiResponse(response, createReservationOperation)
      const list = await listReservations(api)
      expect(list.body).toHaveLength(2)
    }
  })

  it('возвращает 409 без fieldErrors и без данных существующей Записи', async () => {
    await createAllMeetingTypes(api)
    const existingGuest = {
      name: 'Чужой Гость',
      email: 'foreign@example.com',
      comment: 'Секретный комментарий',
    }
    const existing = await postReservation(
      api,
      reservationBody('consultation-60', moscowTime(10), existingGuest),
    )
    expect(existing.status).toBe(201)
    expectOpenApiResponse(existing, createReservationOperation)

    const response = await postReservation(
      api,
      reservationBody('consultation-60', moscowTime(10), {
        name: 'Другой Гость',
        email: 'other@example.com',
      }),
    )

    expect(response.status).toBe(409)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual(conflictBody)
    expect(response.body).not.toHaveProperty('fieldErrors')
    expect(response.body).not.toHaveProperty('guest')
    expect(response.body).not.toHaveProperty('id')
    expect(response.body).not.toHaveProperty('meetingType')

    const serialized = JSON.stringify(response.body)
    expect(serialized).not.toContain(existingGuest.name)
    expect(serialized).not.toContain(existingGuest.email)
    expect(serialized).not.toContain(existingGuest.comment)
    expect(serialized).not.toContain(existing.body.id)
    expectOpenApiResponse(response, createReservationOperation)
  })

  it('обрабатывает повторную отправку того же времени как обычный Конфликт', async () => {
    await createAllMeetingTypes(api)
    const body = reservationBody('consultation-60', moscowTime(10))

    const first = await postReservation(api, body)
    expect(first.status).toBe(201)
    expectOpenApiResponse(first, createReservationOperation)

    const second = await postReservation(api, body)
    expectConflict(second)

    const list = await listReservations(api)
    expect(list.body).toHaveLength(1)
    expect(list.body[0]?.id).toBe(first.body.id)
  })

  describe('порядок проверок', () => {
    it('проверяет поля раньше Конфликта', async () => {
      await createAllMeetingTypes(api)
      const start = moscowTime(10)
      const existing = await postReservation(
        api,
        reservationBody('consultation-60', start),
      )
      expect(existing.status).toBe(201)
      expectOpenApiResponse(existing, createReservationOperation)

      const response = await postReservation(
        api,
        reservationBody('consultation-60', start, { name: '', email: 'не email' }),
      )

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Проверьте заполнение полей',
        fieldErrors: [
          { field: 'guest.name', message: fieldMessages['guest.name'] },
          { field: 'guest.email', message: fieldMessages['guest.email'] },
        ],
      })
      expectOpenApiResponse(response, createReservationOperation)

      const list = await listReservations(api)
      expect(list.body).toHaveLength(1)
      expect(list.body[0]?.id).toBe(existing.body.id)
    })

    it('проверяет существование Типа встречи раньше Конфликта', async () => {
      await createAllMeetingTypes(api)
      const start = moscowTime(10)
      const existing = await postReservation(
        api,
        reservationBody('consultation-60', start),
      )
      expect(existing.status).toBe(201)
      expectOpenApiResponse(existing, createReservationOperation)

      const response = await postReservation(
        api,
        reservationBody('missing-type', start, {
          name: 'Иван',
          email: 'ivan@example.com',
        }),
      )

      expect(response.status).toBe(404)
      expect(response.body).toEqual(notFoundBody)
      expect(response.body).not.toHaveProperty('fieldErrors')
      expectOpenApiResponse(response, createReservationOperation)

      const list = await listReservations(api)
      expect(list.body).toHaveLength(1)
      expect(list.body[0]?.id).toBe(existing.body.id)
    })

    it('проверяет правила Слота раньше Конфликта', async () => {
      await createAllMeetingTypes(api)
      const existing = await postReservation(
        api,
        reservationBody('consultation-60', moscowTime(10)),
      )
      expect(existing.status).toBe(201)
      expectOpenApiResponse(existing, createReservationOperation)

      const response = await postReservation(
        api,
        reservationBody('consultation-60', moscowTime(10, 30), {
          name: 'Иван',
          email: 'ivan@example.com',
        }),
      )

      expect(response.status).toBe(400)
      expect(response.body).toEqual(slotNotAvailableBody)
      expect(response.body).not.toHaveProperty('fieldErrors')
      expectOpenApiResponse(response, createReservationOperation)

      const list = await listReservations(api)
      expect(list.body).toHaveLength(1)
      expect(list.body[0]?.id).toBe(existing.body.id)
    })

    it('при валидных данных на занятом Слоте возвращает 409 RESERVATION_CONFLICT', async () => {
      await createAllMeetingTypes(api)
      const start = moscowTime(10)
      const existing = await postReservation(
        api,
        reservationBody('consultation-60', start),
      )
      expect(existing.status).toBe(201)
      expectOpenApiResponse(existing, createReservationOperation)

      const response = await postReservation(
        api,
        reservationBody('consultation-60', start),
      )

      expectConflict(response)
    })
  })

  describe('одновременные запросы', () => {
    it('на один Слот: ровно одна Запись 201, остальные 409 RESERVATION_CONFLICT', async () => {
      await createAllMeetingTypes(api)
      const start = moscowTime(10)
      const responses = await Promise.all(
        Array.from({ length: 5 }, (_, index) =>
          postReservation(
            api,
            reservationBody('consultation-60', start, guestWithIndex(index)),
          ),
        ),
      )

      for (const response of responses) {
        if (response.status === 201) {
          expectOpenApiResponse(response, createReservationOperation)
        } else {
          expectConflict(response)
        }
      }

      const created = responses.filter((response) => response.status === 201)
      const conflicts = responses.filter((response) => response.status === 409)
      expect(created).toHaveLength(1)
      expect(conflicts).toHaveLength(4)

      const winner = created[0]
      if (winner === undefined) {
        throw new Error('Expected exactly one created reservation')
      }
      const list = await listReservations(api)
      expect(list.body).toHaveLength(1)
      expect(list.body[0]?.id).toBe(winner.body.id)
    })

    it('на частично пересекающиеся Слоты разных Типов встреч: ровно одна Запись 201, остальные 409 RESERVATION_CONFLICT', async () => {
      await createAllMeetingTypes(api)
      const requests = [
        { meetingTypeId: 'consultation-60', start: moscowTime(10), index: 0 },
        { meetingTypeId: 'intro-30', start: moscowTime(10, 30), index: 1 },
        { meetingTypeId: 'consultation-60', start: moscowTime(10), index: 2 },
        { meetingTypeId: 'intro-30', start: moscowTime(10, 30), index: 3 },
      ]

      const responses = await Promise.all(
        requests.map(({ meetingTypeId, start, index }) =>
          postReservation(
            api,
            reservationBody(meetingTypeId, start, guestWithIndex(index)),
          ),
        ),
      )

      for (const response of responses) {
        if (response.status === 201) {
          expectOpenApiResponse(response, createReservationOperation)
        } else {
          expectConflict(response)
        }
      }

      const created = responses.filter((response) => response.status === 201)
      const conflicts = responses.filter((response) => response.status === 409)
      expect(created).toHaveLength(1)
      expect(conflicts).toHaveLength(3)

      const winner = created[0]
      if (winner === undefined) {
        throw new Error('Expected exactly one created reservation')
      }
      const list = await listReservations(api)
      expect(list.body).toHaveLength(1)
      expect(list.body[0]?.id).toBe(winner.body.id)
      expect(list.body[0]?.start).toBe(winner.body.start)
    })

    it('создаёт все Записи при одновременных запросах на непересекающиеся и примыкающие интервалы', async () => {
      await createAllMeetingTypes(api)
      const requests = [
        { meetingTypeId: 'intro-30', start: moscowTime(9, 30), index: 0 },
        { meetingTypeId: 'consultation-60', start: moscowTime(10), index: 1 },
        { meetingTypeId: 'consultation-60', start: moscowTime(11), index: 2 },
        { meetingTypeId: 'intro-30', start: moscowTime(12), index: 3 },
      ]

      const responses = await Promise.all(
        requests.map(({ meetingTypeId, start, index }) =>
          postReservation(
            api,
            reservationBody(meetingTypeId, start, guestWithIndex(index)),
          ),
        ),
      )

      for (const response of responses) {
        expect(response.status).toBe(201)
        expectOpenApiResponse(response, createReservationOperation)
      }

      const list = await listReservations(api)
      expect(list.body).toHaveLength(4)
      expect(list.body.map((reservation) => reservation.start)).toEqual(
        requests.map((request) => request.start),
      )
    })

    it('невалидный запрос не создаёт Запись и не мешает одновременному валидному запросу', async () => {
      await createAllMeetingTypes(api)
      const start = moscowTime(10)
      const [invalidFields, invalidSlot, valid] = await Promise.all([
        postReservation(
          api,
          reservationBody('consultation-60', start, {
            name: '',
            email: 'не email',
          }),
        ),
        postReservation(
          api,
          reservationBody('consultation-60', moscowTime(10, 30)),
        ),
        postReservation(api, reservationBody('consultation-60', start, guestWithIndex(1))),
      ])

      expect(invalidFields.status).toBe(400)
      expect(invalidFields.body).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Проверьте заполнение полей',
        fieldErrors: [
          { field: 'guest.name', message: fieldMessages['guest.name'] },
          { field: 'guest.email', message: fieldMessages['guest.email'] },
        ],
      })
      expectOpenApiResponse(invalidFields, createReservationOperation)

      expect(invalidSlot.status).toBe(400)
      expect(invalidSlot.body).toEqual(slotNotAvailableBody)
      expectOpenApiResponse(invalidSlot, createReservationOperation)

      expect(valid.status).toBe(201)
      expectOpenApiResponse(valid, createReservationOperation)

      const list = await listReservations(api)
      expect(list.body).toHaveLength(1)
      expect(list.body[0]?.id).toBe(valid.body.id)
    })
  })
})
