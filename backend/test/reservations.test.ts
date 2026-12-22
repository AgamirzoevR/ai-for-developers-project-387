import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMeetingType } from './helpers/fixtures.js'
import { startTestApp, type TestApp } from './helpers/http.js'
import { expectOpenApiResponse, loadProjectOpenApiDocument } from './helpers/openapi.js'

const createReservationOperation = { method: 'POST', path: '/api/reservations' } as const

function getSlotsOperation(id: string) {
  return { method: 'GET', path: `/api/meeting-types/${id}/slots` } as const
}

const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

const notFoundBody = {
  code: 'MEETING_TYPE_NOT_FOUND',
  message: 'Тип встречи не найден',
}

const slotNotAvailableBody = {
  code: 'SLOT_NOT_AVAILABLE',
  message: 'Это время недоступно для записи. Выберите другое время.',
}

const fieldMessages = {
  meetingTypeId: 'Укажите id типа встречи',
  start: 'Укажите время начала в формате 2026-12-21T07:00:00Z',
  'guest.name': 'Укажите имя до 100 символов',
  'guest.email': 'Укажите email в формате name@example.com',
  'guest.comment': 'Комментарий должен быть строкой не длиннее 500 символов',
} as const

type FieldName = keyof typeof fieldMessages

const defaultGuest = {
  name: 'Анна Петрова',
  email: 'anna@example.com',
  comment: 'Нужно обсудить сроки проекта',
}

function validReservationBody(overrides: Record<string, unknown> = {}) {
  return {
    meetingTypeId: 'consultation-60',
    start: '2026-12-21T06:00:00Z',
    guest: { ...defaultGuest },
    ...overrides,
  }
}

function bodyWithGuest(guestOverrides: Record<string, unknown>) {
  return validReservationBody({ guest: { ...defaultGuest, ...guestOverrides } })
}

function expectValidationFieldsResponse(
  response: { status: number; body: unknown },
  fieldErrors: Array<{ field: FieldName; message: string }>,
) {
  expect(response.status).toBe(400)
  expect(response.body).toEqual({
    code: 'VALIDATION_ERROR',
    message: 'Проверьте заполнение полей',
    fieldErrors,
  })
  expectOpenApiResponse(response, createReservationOperation)
}

function expectSlotNotAvailable(response: { status: number; body: unknown }) {
  expect(response.status).toBe(400)
  expect(response.body).toEqual(slotNotAvailableBody)
  expect(response.body).not.toHaveProperty('fieldErrors')
  expectOpenApiResponse(response, createReservationOperation)
}

describe('POST /api/reservations', () => {
  let api: TestApp
  let currentNow: Date

  beforeEach(async () => {
    currentNow = new Date('2026-12-21T05:00:00Z')
    api = await startTestApp({ now: () => currentNow })
  })

  afterEach(async () => {
    await api.close()
  })

  it('создаёт Запись на свободный Слот и возвращает 201 с полным телом', async () => {
    await createMeetingType(api)

    const response = await api.request<Record<string, unknown>>('/api/reservations', {
      method: 'POST',
      json: {
        meetingTypeId: '  consultation-60  ',
        start: '2026-12-21T06:00:00Z',
        guest: {
          name: '  Анна Петрова  ',
          email: '  Anna.Petrova@Example.COM  ',
          comment: '  Нужно обсудить сроки проекта  ',
        },
        unknownField: 'игнорируется',
        end: '2030-01-01T00:00:00Z',
      },
    })

    expect(response.status).toBe(201)
    expect(response.headers.get('content-type')).toContain('application/json')
    const body = response.body as {
      id: string
      meetingType: { id: string; title: string }
      start: string
      end: string
      guest: { name: string; email: string; comment: string }
    }
    expect(body.id).toMatch(uuidV4Pattern)
    expect(body).toEqual({
      id: body.id,
      meetingType: { id: 'consultation-60', title: 'Консультация' },
      start: '2026-12-21T06:00:00Z',
      end: '2026-12-21T07:00:00Z',
      guest: {
        name: 'Анна Петрова',
        email: 'Anna.Petrova@Example.COM',
        comment: 'Нужно обсудить сроки проекта',
      },
    })
    expectOpenApiResponse(response, createReservationOperation)
  })

  it('генерирует уникальные UUID v4 для разных Записей', async () => {
    await createMeetingType(api)

    const first = await api.request<{ id: string }>('/api/reservations', {
      method: 'POST',
      json: validReservationBody({ start: '2026-12-21T06:00:00Z' }),
    })
    const second = await api.request<{ id: string }>('/api/reservations', {
      method: 'POST',
      json: validReservationBody({ start: '2026-12-21T07:00:00Z' }),
    })

    expect(first.status).toBe(201)
    expect(second.status).toBe(201)
    expect(first.body.id).toMatch(uuidV4Pattern)
    expect(second.body.id).toMatch(uuidV4Pattern)
    expect(first.body.id).not.toBe(second.body.id)
    expectOpenApiResponse(first, createReservationOperation)
    expectOpenApiResponse(second, createReservationOperation)
  })

  it.each([
    ['поле отсутствует', undefined],
    ['пустая строка', ''],
    ['только пробелы', '   \t\n  '],
  ])('сохраняет комментарий пустой строкой, если %s', async (_label, comment) => {
    await createMeetingType(api)

    const response = await api.request<Record<string, unknown>>('/api/reservations', {
      method: 'POST',
      json: bodyWithGuest({ comment }),
    })

    expect(response.status).toBe(201)
    expect(response.body.guest).toEqual({
      name: 'Анна Петрова',
      email: 'anna@example.com',
      comment: '',
    })
    expectOpenApiResponse(response, createReservationOperation)
  })

  it('сохраняет многострочный комментарий после обрезки краёв', async () => {
    await createMeetingType(api)

    const response = await api.request<{
      guest: { name: string; email: string; comment: string }
    }>('/api/reservations', {
      method: 'POST',
      json: bodyWithGuest({
        comment: '  Первая строка\nвторая строка  ',
        unknownGuestField: 'игнорируется',
      }),
    })

    expect(response.status).toBe(201)
    expect(response.body.guest).toEqual({
      name: 'Анна Петрова',
      email: 'anna@example.com',
      comment: 'Первая строка\nвторая строка',
    })
    expect(response.body.guest).not.toHaveProperty('unknownGuestField')
    expectOpenApiResponse(response, createReservationOperation)
  })

  it('обрезает пробелы и принимает граничные значения полей', async () => {
    await createMeetingType(api)
    const longLocalPart = 'a'.repeat(242)
    const boundaryEmail = `${longLocalPart}@example.com`
    expect(boundaryEmail).toHaveLength(254)

    const cases = [
      {
        request: bodyWithGuest({
          name: `  ${'ж'.repeat(100)}  `,
          email: `  ${boundaryEmail}  `,
          comment: `  ${'к'.repeat(500)}  `,
        }),
        expectedGuest: {
          name: 'ж'.repeat(100),
          email: boundaryEmail,
          comment: 'к'.repeat(500),
        },
      },
      {
        request: validReservationBody({
          start: '2026-12-21T07:00:00Z',
          guest: {
            ...defaultGuest,
            name: '  Ян  ',
            email: '  Yan@Example.COM  ',
            comment: '  Строка 1\n\nСтрока 3  ',
          },
        }),
        expectedGuest: {
          name: 'Ян',
          email: 'Yan@Example.COM',
          comment: 'Строка 1\n\nСтрока 3',
        },
      },
    ]

    for (const testCase of cases) {
      const response = await api.request<{ guest: Record<string, unknown> }>(
        '/api/reservations',
        {
          method: 'POST',
          json: testCase.request,
        },
      )

      expect(response.status).toBe(201)
      expect(response.body.guest).toEqual(testCase.expectedGuest)
      expectOpenApiResponse(response, createReservationOperation)
    }
  })

  it.each([
    ['30 минут', 30, 'half-hour', '2026-12-21T06:00:00Z', '2026-12-21T06:30:00Z'],
    ['45 минут', 45, 'forty-five', '2026-12-21T06:45:00Z', '2026-12-21T07:30:00Z'],
    ['540 минут', 540, 'full-day', '2026-12-21T06:00:00Z', '2026-12-21T15:00:00Z'],
  ])(
    'вычисляет end как start + durationMinutes для Типа встречи %s',
    async (_label, durationMinutes, id, start, expectedEnd) => {
      await createMeetingType(api, {
        id,
        title: 'Тип',
        durationMinutes,
      })

      const response = await api.request<{ start: string; end: string }>(
        '/api/reservations',
        {
          method: 'POST',
          json: validReservationBody({ meetingTypeId: id, start }),
        },
      )

      expect(response.status).toBe(201)
      expect(response.body.start).toBe(start)
      expect(response.body.end).toBe(expectedEnd)
      expectOpenApiResponse(response, createReservationOperation)
    },
  )

  it.each<[string, Record<string, unknown>, FieldName]>([
    [
      'meetingTypeId отсутствует',
      validReservationBody({ meetingTypeId: undefined }),
      'meetingTypeId',
    ],
    ['meetingTypeId не строка (число)', validReservationBody({ meetingTypeId: 123 }), 'meetingTypeId'],
    ['meetingTypeId не строка (null)', validReservationBody({ meetingTypeId: null }), 'meetingTypeId'],
    ['meetingTypeId пустой', validReservationBody({ meetingTypeId: '' }), 'meetingTypeId'],
    [
      'meetingTypeId из пробелов',
      validReservationBody({ meetingTypeId: '   \t\n  ' }),
      'meetingTypeId',
    ],
    ['start отсутствует', validReservationBody({ start: undefined }), 'start'],
    ['start не строка', validReservationBody({ start: 123 }), 'start'],
    ['start пустой', validReservationBody({ start: '' }), 'start'],
    [
      'start с другим смещением',
      validReservationBody({ start: '2026-12-21T09:00:00+03:00' }),
      'start',
    ],
    ['start без секунд', validReservationBody({ start: '2026-12-21T06:00Z' }), 'start'],
    [
      'start с миллисекундами',
      validReservationBody({ start: '2026-12-21T06:00:00.000Z' }),
      'start',
    ],
    [
      'start со строчной z',
      validReservationBody({ start: '2026-12-21T06:00:00z' }),
      'start',
    ],
    [
      'start с пробелами по краям',
      validReservationBody({ start: ' 2026-12-21T06:00:00Z ' }),
      'start',
    ],
    [
      'start в другом формате',
      validReservationBody({ start: '2026-12-21 06:00:00' }),
      'start',
    ],
    [
      'start с несуществующей датой',
      validReservationBody({ start: '2026-02-30T06:00:00Z' }),
      'start',
    ],
    [
      'start с несуществующим временем',
      validReservationBody({ start: '2026-12-21T24:00:00Z' }),
      'start',
    ],
    [
      'start с секундами 60',
      validReservationBody({ start: '2026-12-21T06:00:60Z' }),
      'start',
    ],
    ['guest.name отсутствует', bodyWithGuest({ name: undefined }), 'guest.name'],
    ['guest.name не строка (число)', bodyWithGuest({ name: 123 }), 'guest.name'],
    ['guest.name не строка (null)', bodyWithGuest({ name: null }), 'guest.name'],
    ['guest.name пустой', bodyWithGuest({ name: '' }), 'guest.name'],
    ['guest.name из пробелов', bodyWithGuest({ name: '  \t ' }), 'guest.name'],
    ['guest.name длиннее 100 символов', bodyWithGuest({ name: 'а'.repeat(101) }), 'guest.name'],
    ['guest.email отсутствует', bodyWithGuest({ email: undefined }), 'guest.email'],
    ['guest.email не строка (число)', bodyWithGuest({ email: 123 }), 'guest.email'],
    ['guest.email не строка (null)', bodyWithGuest({ email: null }), 'guest.email'],
    ['guest.email пустой', bodyWithGuest({ email: '' }), 'guest.email'],
    ['guest.email из пробелов', bodyWithGuest({ email: '   ' }), 'guest.email'],
    [
      'guest.email длиннее 254 символов',
      bodyWithGuest({ email: `${'a'.repeat(243)}@example.com` }),
      'guest.email',
    ],
    [
      'guest.email без @',
      bodyWithGuest({ email: 'name.example.com' }),
      'guest.email',
    ],
    ['guest.email без домена', bodyWithGuest({ email: 'name@' }), 'guest.email'],
    [
      'guest.email без локальной части',
      bodyWithGuest({ email: '@example.com' }),
      'guest.email',
    ],
    [
      'guest.email без точки в домене',
      bodyWithGuest({ email: 'name@example' }),
      'guest.email',
    ],
    [
      'guest.email с двумя @',
      bodyWithGuest({ email: 'name@@example.com' }),
      'guest.email',
    ],
    [
      'guest.email с пустой меткой домена',
      bodyWithGuest({ email: 'name@example..com' }),
      'guest.email',
    ],
    [
      'guest.email с доменом, начинающимся с точки',
      bodyWithGuest({ email: 'name@.example.com' }),
      'guest.email',
    ],
    [
      'guest.email с доменом, заканчивающимся точкой',
      bodyWithGuest({ email: 'name@example.' }),
      'guest.email',
    ],
    [
      'guest.email с пробелом в локальной части',
      bodyWithGuest({ email: 'na me@example.com' }),
      'guest.email',
    ],
    [
      'guest.email с пробелом в домене',
      bodyWithGuest({ email: 'name@exa mple.com' }),
      'guest.email',
    ],
    [
      'guest.comment не строка (число)',
      bodyWithGuest({ comment: 123 }),
      'guest.comment',
    ],
    ['guest.comment не строка (null)', bodyWithGuest({ comment: null }), 'guest.comment'],
    [
      'guest.comment не строка (массив)',
      bodyWithGuest({ comment: ['текст'] }),
      'guest.comment',
    ],
    [
      'guest.comment не строка (булево)',
      bodyWithGuest({ comment: true }),
      'guest.comment',
    ],
    [
      'guest.comment длиннее 500 символов',
      bodyWithGuest({ comment: 'о'.repeat(501) }),
      'guest.comment',
    ],
  ])('возвращает 400 VALIDATION_ERROR для поля: %s', async (_label, body, field) => {
    await createMeetingType(api)

    const response = await api.request('/api/reservations', {
      method: 'POST',
      json: body,
    })

    expectValidationFieldsResponse(response, [
      { field, message: fieldMessages[field] },
    ])
  })

  it.each<[string, unknown]>([
    ['отсутствует', undefined],
    ['null', null],
    ['строка', 'Анна Петрова'],
    ['массив', ['Анна Петрова']],
    ['число', 42],
  ])(
    'если guest %s, возвращает ошибки только по guest.name и guest.email',
    async (_label, guest) => {
      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ guest }),
      })

      expectValidationFieldsResponse(response, [
        { field: 'guest.name', message: fieldMessages['guest.name'] },
        { field: 'guest.email', message: fieldMessages['guest.email'] },
      ])
    },
  )

  it('возвращает ошибки всех полей в порядке meetingTypeId, start, guest.name, guest.email, guest.comment', async () => {
    const response = await api.request('/api/reservations', {
      method: 'POST',
      json: {
        meetingTypeId: '   ',
        start: 'не дата',
        guest: {
          name: '',
          email: 'не email',
          comment: 42,
        },
      },
    })

    expectValidationFieldsResponse(response, [
      { field: 'meetingTypeId', message: fieldMessages.meetingTypeId },
      { field: 'start', message: fieldMessages.start },
      { field: 'guest.name', message: fieldMessages['guest.name'] },
      { field: 'guest.email', message: fieldMessages['guest.email'] },
      { field: 'guest.comment', message: fieldMessages['guest.comment'] },
    ])
  })

  it('сохраняет порядок fieldErrors при отсутствующем guest', async () => {
    const response = await api.request('/api/reservations', {
      method: 'POST',
      json: {
        meetingTypeId: 1,
        start: 2,
        guest: null,
      },
    })

    expectValidationFieldsResponse(response, [
      { field: 'meetingTypeId', message: fieldMessages.meetingTypeId },
      { field: 'start', message: fieldMessages.start },
      { field: 'guest.name', message: fieldMessages['guest.name'] },
      { field: 'guest.email', message: fieldMessages['guest.email'] },
    ])
  })

  it.each([
    ['невалидный JSON', '{ "meetingTypeId": "broken"'],
    ['пустое тело', ''],
    ['JSON-массив', '[]'],
    ['JSON-строка', '"text"'],
    ['JSON-число', '42'],
    ['JSON-булево', 'true'],
    ['JSON-null', 'null'],
  ])(
    'возвращает 400 VALIDATION_ERROR «Некорректный запрос» для тела: %s',
    async (_label, body) => {
      const response = await api.request('/api/reservations', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      })

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Некорректный запрос',
      })
      expect(response.body).not.toHaveProperty('fieldErrors')
      expectOpenApiResponse(response, createReservationOperation)
    },
  )

  it('возвращает 400 VALIDATION_ERROR «Некорректный запрос» без тела запроса', async () => {
    const response = await api.request('/api/reservations', { method: 'POST' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Некорректный запрос',
    })
    expect(response.body).not.toHaveProperty('fieldErrors')
    expectOpenApiResponse(response, createReservationOperation)
  })

  it('возвращает 404 MEETING_TYPE_NOT_FOUND без fieldErrors для неизвестного Типа встречи', async () => {
    const response = await api.request('/api/reservations', {
      method: 'POST',
      json: validReservationBody({ meetingTypeId: 'missing-type' }),
    })

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual(notFoundBody)
    expect(response.body).not.toHaveProperty('fieldErrors')
    expectOpenApiResponse(response, createReservationOperation)
  })

  it('проверяет поля раньше существования Типа встречи', async () => {
    const response = await api.request('/api/reservations', {
      method: 'POST',
      json: {
        meetingTypeId: 'missing-type',
        start: 'не дата',
        guest: { name: '', email: 'не email', comment: 42 },
      },
    })

    expectValidationFieldsResponse(response, [
      { field: 'start', message: fieldMessages.start },
      { field: 'guest.name', message: fieldMessages['guest.name'] },
      { field: 'guest.email', message: fieldMessages['guest.email'] },
      { field: 'guest.comment', message: fieldMessages['guest.comment'] },
    ])
  })

  it('проверяет поля раньше правил Слота', async () => {
    await createMeetingType(api)

    const response = await api.request('/api/reservations', {
      method: 'POST',
      json: validReservationBody({
        start: '2026-12-26T07:00:00Z',
        guest: { ...defaultGuest, name: '' },
      }),
    })

    expectValidationFieldsResponse(response, [
      { field: 'guest.name', message: fieldMessages['guest.name'] },
    ])
  })

  it('проверяет существование Типа встречи раньше правил Слота', async () => {
    const response = await api.request('/api/reservations', {
      method: 'POST',
      json: validReservationBody({
        meetingTypeId: 'missing-type',
        start: '2026-12-26T07:00:00Z',
      }),
    })

    expect(response.status).toBe(404)
    expect(response.body).toEqual(notFoundBody)
    expect(response.body).not.toHaveProperty('fieldErrors')
    expectOpenApiResponse(response, createReservationOperation)
  })

  describe('правила Слота', () => {
    it('отклоняет старт вчерашнего дня — до начала Окна записи', async () => {
      currentNow = new Date('2026-12-22T05:00:00Z')
      await createMeetingType(api)

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ start: '2026-12-21T07:00:00Z' }),
      })

      expectSlotNotAvailable(response)
    })

    it('отклоняет старт после последнего дня Окна записи', async () => {
      await createMeetingType(api)

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ start: '2027-01-04T07:00:00Z' }),
      })

      expectSlotNotAvailable(response)
    })

    it('принимает первый и последний рабочий день Окна записи', async () => {
      await createMeetingType(api)

      for (const start of ['2026-12-21T06:00:00Z', '2027-01-01T07:00:00Z']) {
        const response = await api.request('/api/reservations', {
          method: 'POST',
          json: validReservationBody({ start }),
        })

        expect(response.status).toBe(201)
        expectOpenApiResponse(response, createReservationOperation)
      }
    })

    it('принимает последний Слот дня, заканчивающийся ровно в 18:00', async () => {
      await createMeetingType(api)

      const response = await api.request<{ start: string; end: string }>(
        '/api/reservations',
        {
          method: 'POST',
          json: validReservationBody({ start: '2026-12-21T14:00:00Z' }),
        },
      )

      expect(response.status).toBe(201)
      expect(response.body.start).toBe('2026-12-21T14:00:00Z')
      expect(response.body.end).toBe('2026-12-21T15:00:00Z')
      expectOpenApiResponse(response, createReservationOperation)
    })

    it.each([
      ['субботу', '2026-12-26T07:00:00Z'],
      ['воскресенье', '2026-12-27T07:00:00Z'],
    ])('отклоняет старт в %s', async (_label, start) => {
      await createMeetingType(api)

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ start }),
      })

      expectSlotNotAvailable(response)
    })

    it('отклоняет старт раньше 09:00 по Europe/Moscow', async () => {
      currentNow = new Date('2026-12-21T04:00:00Z')
      await createMeetingType(api)

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ start: '2026-12-21T05:00:00Z' }),
      })

      expectSlotNotAvailable(response)
    })

    it('отклоняет старт в 18:00 и позже по Europe/Moscow', async () => {
      await createMeetingType(api)

      for (const start of ['2026-12-21T15:00:00Z', '2026-12-21T16:00:00Z']) {
        const response = await api.request('/api/reservations', {
          method: 'POST',
          json: validReservationBody({ start }),
        })

        expectSlotNotAvailable(response)
      }
    })

    it('отклоняет старт не по сетке стартов Типа встречи', async () => {
      await createMeetingType(api)

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ start: '2026-12-21T06:30:00Z' }),
      })

      expectSlotNotAvailable(response)
    })

    it('учитывает Шаг стартов, равный длительности выбранного Типа встречи', async () => {
      await createMeetingType(api, { id: 'half-hour', title: 'Полчаса', durationMinutes: 30 })

      const response = await api.request<{ start: string; end: string }>(
        '/api/reservations',
        {
          method: 'POST',
          json: validReservationBody({
            meetingTypeId: 'half-hour',
            start: '2026-12-21T06:30:00Z',
          }),
        },
      )

      expect(response.status).toBe(201)
      expect(response.body.start).toBe('2026-12-21T06:30:00Z')
      expect(response.body.end).toBe('2026-12-21T07:00:00Z')
      expectOpenApiResponse(response, createReservationOperation)
    })

    it('отклоняет старт по сетке, если Слот не помещается до 18:00', async () => {
      await createMeetingType(api, {
        id: 'long-120',
        title: 'Два часа',
        durationMinutes: 120,
      })

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({
          meetingTypeId: 'long-120',
          start: '2026-12-21T14:00:00Z',
        }),
      })

      expectSlotNotAvailable(response)
    })

    it('отклоняет старт, равный «сейчас»', async () => {
      currentNow = new Date('2026-12-21T06:00:00Z')
      await createMeetingType(api)

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ start: '2026-12-21T06:00:00Z' }),
      })

      expectSlotNotAvailable(response)
    })

    it('отклоняет старт раньше «сейчас»', async () => {
      currentNow = new Date('2026-12-21T07:00:00Z')
      await createMeetingType(api)

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ start: '2026-12-21T06:00:00Z' }),
      })

      expectSlotNotAvailable(response)
    })

    it('принимает старт строго позже «сейчас»', async () => {
      currentNow = new Date('2026-12-21T06:00:00Z')
      await createMeetingType(api)

      const response = await api.request('/api/reservations', {
        method: 'POST',
        json: validReservationBody({ start: '2026-12-21T07:00:00Z' }),
      })

      expect(response.status).toBe(201)
      expectOpenApiResponse(response, createReservationOperation)
    })
  })

  it('исключает занятый и пересекающиеся Слоты из ответа Слотов, оставляя примыкающие', async () => {
    await createMeetingType(api)
    await createMeetingType(api, {
      id: 'half-hour',
      title: 'Полчаса',
      durationMinutes: 30,
    })

    const created = await api.request('/api/reservations', {
      method: 'POST',
      json: validReservationBody({ start: '2026-12-21T07:00:00Z' }),
    })
    expect(created.status).toBe(201)
    expectOpenApiResponse(created, createReservationOperation)

    const hourlySlots = await api.request<{
      days: Array<{ date: string; slots: Array<{ start: string; end: string }> }>
    }>('/api/meeting-types/consultation-60/slots')

    expect(hourlySlots.status).toBe(200)
    expect(hourlySlots.body.days[0]?.slots).toEqual([
      { start: '2026-12-21T06:00:00Z', end: '2026-12-21T07:00:00Z' },
      { start: '2026-12-21T08:00:00Z', end: '2026-12-21T09:00:00Z' },
      { start: '2026-12-21T09:00:00Z', end: '2026-12-21T10:00:00Z' },
      { start: '2026-12-21T10:00:00Z', end: '2026-12-21T11:00:00Z' },
      { start: '2026-12-21T11:00:00Z', end: '2026-12-21T12:00:00Z' },
      { start: '2026-12-21T12:00:00Z', end: '2026-12-21T13:00:00Z' },
      { start: '2026-12-21T13:00:00Z', end: '2026-12-21T14:00:00Z' },
      { start: '2026-12-21T14:00:00Z', end: '2026-12-21T15:00:00Z' },
    ])
    expectOpenApiResponse(hourlySlots, getSlotsOperation('consultation-60'))

    const halfHourlySlots = await api.request<{
      days: Array<{ date: string; slots: Array<{ start: string; end: string }> }>
    }>('/api/meeting-types/half-hour/slots')

    expect(halfHourlySlots.status).toBe(200)
    expect(halfHourlySlots.body.days[0]?.slots).toEqual([
      { start: '2026-12-21T06:00:00Z', end: '2026-12-21T06:30:00Z' },
      { start: '2026-12-21T06:30:00Z', end: '2026-12-21T07:00:00Z' },
      { start: '2026-12-21T08:00:00Z', end: '2026-12-21T08:30:00Z' },
      { start: '2026-12-21T08:30:00Z', end: '2026-12-21T09:00:00Z' },
      { start: '2026-12-21T09:00:00Z', end: '2026-12-21T09:30:00Z' },
      { start: '2026-12-21T09:30:00Z', end: '2026-12-21T10:00:00Z' },
      { start: '2026-12-21T10:00:00Z', end: '2026-12-21T10:30:00Z' },
      { start: '2026-12-21T10:30:00Z', end: '2026-12-21T11:00:00Z' },
      { start: '2026-12-21T11:00:00Z', end: '2026-12-21T11:30:00Z' },
      { start: '2026-12-21T11:30:00Z', end: '2026-12-21T12:00:00Z' },
      { start: '2026-12-21T12:00:00Z', end: '2026-12-21T12:30:00Z' },
      { start: '2026-12-21T12:30:00Z', end: '2026-12-21T13:00:00Z' },
      { start: '2026-12-21T13:00:00Z', end: '2026-12-21T13:30:00Z' },
      { start: '2026-12-21T13:30:00Z', end: '2026-12-21T14:00:00Z' },
      { start: '2026-12-21T14:00:00Z', end: '2026-12-21T14:30:00Z' },
      { start: '2026-12-21T14:30:00Z', end: '2026-12-21T15:00:00Z' },
    ])
    expectOpenApiResponse(halfHourlySlots, getSlotsOperation('half-hour'))
  })

  it('описывает операцию и модели в сгенерированной OpenAPI-спецификации', () => {
    const document = loadProjectOpenApiDocument()
    const paths = document.paths as Record<string, unknown>
    const pathItem = paths['/api/reservations'] as Record<string, unknown>
    const post = pathItem.post as { responses?: Record<string, unknown> }
    const schemas = (
      document.components as { schemas?: Record<string, Record<string, unknown>> }
    ).schemas

    expect(Object.keys(post.responses ?? {}).sort()).toEqual(['201', '400', '404', '409'])
    expect(document.components).toMatchObject({
      schemas: {
        CreateReservationRequest: expect.objectContaining({ type: 'object' }),
        GuestDetailsInput: expect.objectContaining({ type: 'object' }),
        GuestDetails: expect.objectContaining({ type: 'object' }),
        MeetingTypeSummary: expect.objectContaining({ type: 'object' }),
        Reservation: expect.objectContaining({ type: 'object' }),
        ErrorResponse: expect.objectContaining({ type: 'object' }),
      },
    })
    expect(schemas?.Reservation?.required).toEqual(
      expect.arrayContaining(['id', 'meetingType', 'start', 'end', 'guest']),
    )
    expect(schemas?.GuestDetails?.required).toEqual(['name', 'email', 'comment'])
    expect(schemas?.CreateReservationRequest?.required).toEqual(
      expect.arrayContaining(['meetingTypeId', 'start', 'guest']),
    )
  })
})
