import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMeetingType } from './helpers/fixtures.js'
import { startTestApp, type TestApp } from './helpers/http.js'
import { expectOpenApiResponse, loadProjectOpenApiDocument } from './helpers/openapi.js'

const createReservationOperation = { method: 'POST', path: '/api/reservations' } as const

const notFoundBody = {
  code: 'MEETING_TYPE_NOT_FOUND',
  message: 'Тип встречи не найден',
}

const workingDayLocalStarts = [9, 10, 11, 12, 13, 14, 15, 16, 17]

const bookingWindowDates = [
  '2026-12-21',
  '2026-12-22',
  '2026-12-23',
  '2026-12-24',
  '2026-12-25',
  '2026-12-26',
  '2026-12-27',
  '2026-12-28',
  '2026-12-29',
  '2026-12-30',
  '2026-12-31',
  '2027-01-01',
  '2027-01-02',
  '2027-01-03',
]

function expectedHourlySlots(date: string, localStartHours: number[]) {
  return localStartHours.map((hour) => {
    const startHour = String(hour - 3).padStart(2, '0')
    const endHour = String(hour - 2).padStart(2, '0')
    return {
      start: `${date}T${startHour}:00:00Z`,
      end: `${date}T${endHour}:00:00Z`,
    }
  })
}

function getMeetingTypeOperation(id: string) {
  return { method: 'GET', path: `/api/meeting-types/${id}` } as const
}

function getSlotsOperation(id: string) {
  return { method: 'GET', path: `/api/meeting-types/${id}/slots` } as const
}

describe('GET /api/meeting-types/{id}', () => {
  let api: TestApp

  beforeEach(async () => {
    api = await startTestApp({ now: () => new Date('2026-12-21T07:15:00Z') })
  })

  afterEach(async () => {
    await api.close()
  })

  it('возвращает один Тип встречи той же формы, что и в Каталоге', async () => {
    await createMeetingType(api, {
      id: 'intro-call',
      title: '  Знакомство  ',
      description: '  Обсудим задачу и сроки  ',
      durationMinutes: 30,
    })

    const response = await api.request('/api/meeting-types/intro-call')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual({
      id: 'intro-call',
      title: 'Знакомство',
      description: 'Обсудим задачу и сроки',
      durationMinutes: 30,
    })
    expectOpenApiResponse(response, getMeetingTypeOperation('intro-call'))
  })

  it('возвращает 404 MEETING_TYPE_NOT_FOUND без fieldErrors для неизвестного id', async () => {
    const response = await api.request('/api/meeting-types/missing-type')

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual(notFoundBody)
    expect(response.body).not.toHaveProperty('fieldErrors')
    expectOpenApiResponse(response, getMeetingTypeOperation('missing-type'))
  })

  it('не проверяет формат id при поиске и отвечает 404 для любого отсутствующего id', async () => {
    const response = await api.request('/api/meeting-types/INVALID_ID')

    expect(response.status).toBe(404)
    expect(response.body).toEqual(notFoundBody)
    expectOpenApiResponse(response, getMeetingTypeOperation('INVALID_ID'))
  })
})

describe('GET /api/meeting-types/{id}/slots', () => {
  let api: TestApp
  let currentNow: Date

  beforeEach(async () => {
    currentNow = new Date('2026-12-21T07:15:00Z')
    api = await startTestApp({ now: () => currentNow })
  })

  afterEach(async () => {
    await api.close()
  })

  it('возвращает полный ответ Слотов на 14 дней для 60 минут в 10:15 по Москве', async () => {
    await createMeetingType(api)

    const response = await api.request('/api/meeting-types/consultation-60/slots')

    const fullDay = (date: string) => ({
      date,
      slots: expectedHourlySlots(date, workingDayLocalStarts),
    })

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual({
      timeZone: 'Europe/Moscow',
      workingHours: {
        weekdays: ['mon', 'tue', 'wed', 'thu', 'fri'],
        startTime: '09:00',
        endTime: '18:00',
      },
      bookingWindow: {
        startDate: '2026-12-21',
        endDate: '2027-01-03',
      },
      days: [
        {
          date: '2026-12-21',
          slots: expectedHourlySlots('2026-12-21', [11, 12, 13, 14, 15, 16, 17]),
        },
        fullDay('2026-12-22'),
        fullDay('2026-12-23'),
        fullDay('2026-12-24'),
        fullDay('2026-12-25'),
        { date: '2026-12-26', slots: [] },
        { date: '2026-12-27', slots: [] },
        fullDay('2026-12-28'),
        fullDay('2026-12-29'),
        fullDay('2026-12-30'),
        fullDay('2026-12-31'),
        fullDay('2027-01-01'),
        { date: '2027-01-02', slots: [] },
        { date: '2027-01-03', slots: [] },
      ],
    })
    expect(
      (response.body as { days: Array<{ date: string }> }).days.map((day) => day.date),
    ).toEqual(bookingWindowDates)
    expectOpenApiResponse(response, getSlotsOperation('consultation-60'))
  })

  it('отдаёт все 14 дней по возрастанию и пустые slots у выходных', async () => {
    await createMeetingType(api, { id: 'half-hour', durationMinutes: 30 })

    const response = await api.request<{
      days: Array<{ date: string; slots: Array<{ start: string; end: string }> }>
    }>('/api/meeting-types/half-hour/slots')

    expect(response.status).toBe(200)
    expect(response.body.days).toHaveLength(14)
    expect(response.body.days.map((day) => day.date)).toEqual(bookingWindowDates)
    expect(
      response.body.days
        .filter((day) => ['2026-12-26', '2026-12-27', '2027-01-02', '2027-01-03'].includes(day.date))
        .every((day) => day.slots.length === 0),
    ).toBe(true)
    expect(response.body.days[0]?.slots[0]).toEqual({
      start: '2026-12-21T07:30:00Z',
      end: '2026-12-21T08:00:00Z',
    })
    expect(response.body.days[0]?.slots.at(-1)).toEqual({
      start: '2026-12-21T14:30:00Z',
      end: '2026-12-21T15:00:00Z',
    })
    expectOpenApiResponse(response, getSlotsOperation('half-hour'))
  })

  it('исключает старт, равный «сейчас», и включает старт строго позже', async () => {
    await createMeetingType(api)

    currentNow = new Date('2026-12-21T07:00:00Z')
    const exactHour = await api.request<{
      days: Array<{ date: string; slots: Array<{ start: string; end: string }> }>
    }>('/api/meeting-types/consultation-60/slots')

    expect(exactHour.status).toBe(200)
    expect(exactHour.body.days[0]?.slots[0]).toEqual({
      start: '2026-12-21T08:00:00Z',
      end: '2026-12-21T09:00:00Z',
    })
    expect(
      exactHour.body.days[0]?.slots.some((slot) => slot.start <= '2026-12-21T07:00:00Z'),
    ).toBe(false)
    expectOpenApiResponse(exactHour, getSlotsOperation('consultation-60'))

    currentNow = new Date('2026-12-21T06:00:00Z')
    const exactWorkStart = await api.request<{
      days: Array<{ date: string; slots: Array<{ start: string; end: string }> }>
    }>('/api/meeting-types/consultation-60/slots')

    expect(exactWorkStart.status).toBe(200)
    expect(exactWorkStart.body.days[0]?.slots[0]).toEqual({
      start: '2026-12-21T07:00:00Z',
      end: '2026-12-21T08:00:00Z',
    })
    expect(
      exactWorkStart.body.days[0]?.slots.some(
        (slot) => slot.start === '2026-12-21T06:00:00Z',
      ),
    ).toBe(false)
    expectOpenApiResponse(exactWorkStart, getSlotsOperation('consultation-60'))
  })

  it('строит Окно записи от сегодняшнего дня до сегодня + 13 и сдвигает его в 21:00 UTC', async () => {
    await createMeetingType(api)

    currentNow = new Date('2026-12-21T20:59:59Z')
    const endOfDay = await api.request<{
      bookingWindow: { startDate: string; endDate: string }
      days: Array<{ date: string; slots: unknown[] }>
    }>('/api/meeting-types/consultation-60/slots')

    expect(endOfDay.status).toBe(200)
    expect(endOfDay.body.bookingWindow).toEqual({
      startDate: '2026-12-21',
      endDate: '2027-01-03',
    })
    expect(endOfDay.body.days).toHaveLength(14)
    expect(endOfDay.body.days[0]?.date).toBe('2026-12-21')
    expect(endOfDay.body.days.at(-1)?.date).toBe('2027-01-03')
    expect(endOfDay.body.days.some((day) => day.date === '2027-01-04')).toBe(false)
    expectOpenApiResponse(endOfDay, getSlotsOperation('consultation-60'))

    currentNow = new Date('2026-12-21T21:00:00Z')
    const nextDay = await api.request<{
      bookingWindow: { startDate: string; endDate: string }
      days: Array<{ date: string; slots: Array<{ start: string; end: string }> }>
    }>('/api/meeting-types/consultation-60/slots')

    expect(nextDay.status).toBe(200)
    expect(nextDay.body.bookingWindow).toEqual({
      startDate: '2026-12-22',
      endDate: '2027-01-04',
    })
    expect(nextDay.body.days).toHaveLength(14)
    expect(nextDay.body.days[0]?.date).toBe('2026-12-22')
    expect(nextDay.body.days.at(-1)?.date).toBe('2027-01-04')
    expect(nextDay.body.days.some((day) => day.date === '2026-12-21')).toBe(false)
    expect(nextDay.body.days[0]?.slots[0]).toEqual({
      start: '2026-12-22T06:00:00Z',
      end: '2026-12-22T07:00:00Z',
    })
    expectOpenApiResponse(nextDay, getSlotsOperation('consultation-60'))
  })

  it('не читает параметры запроса и всегда отдаёт текущее Окно записи', async () => {
    await createMeetingType(api)

    const response = await api.request<{
      bookingWindow: { startDate: string; endDate: string }
      days: Array<{ date: string; slots: unknown[] }>
    }>(
      '/api/meeting-types/consultation-60/slots?date=2027-01-01&durationMinutes=15&timeZone=UTC',
    )

    expect(response.status).toBe(200)
    expect(response.body.bookingWindow).toEqual({
      startDate: '2026-12-21',
      endDate: '2027-01-03',
    })
    expect(response.body.days).toHaveLength(14)
    expect(response.body.days[0]?.slots).toHaveLength(7)
    expectOpenApiResponse(response, getSlotsOperation('consultation-60'))
  })

  it('исключает Слоты, пересекающиеся с существующими Записями любого Типа встречи', async () => {
    await createMeetingType(api)
    await createMeetingType(api, {
      id: 'other-type',
      title: 'Другой тип',
      durationMinutes: 30,
    })
    currentNow = new Date('2026-12-21T05:00:00Z')

    const otherTypeReservation = await api.request('/api/reservations', {
      method: 'POST',
      json: {
        meetingTypeId: 'other-type',
        start: '2026-12-21T07:00:00Z',
        guest: { name: 'Анна Петрова', email: 'anna@example.com', comment: '' },
      },
    })
    expect(otherTypeReservation.status).toBe(201)
    expectOpenApiResponse(otherTypeReservation, createReservationOperation)

    const consultationReservation = await api.request('/api/reservations', {
      method: 'POST',
      json: {
        meetingTypeId: 'consultation-60',
        start: '2026-12-21T08:00:00Z',
        guest: { name: 'Иван Иванов', email: 'ivan@example.com', comment: '' },
      },
    })
    expect(consultationReservation.status).toBe(201)
    expectOpenApiResponse(consultationReservation, createReservationOperation)

    const response = await api.request<{
      days: Array<{ date: string; slots: Array<{ start: string; end: string }> }>
    }>('/api/meeting-types/consultation-60/slots')

    expect(response.status).toBe(200)
    expect(response.body.days[0]?.slots).toEqual(
      expectedHourlySlots('2026-12-21', [9, 12, 13, 14, 15, 16, 17]),
    )
    expectOpenApiResponse(response, getSlotsOperation('consultation-60'))
  })

  it('возвращает 404 MEETING_TYPE_NOT_FOUND без fieldErrors для неизвестного id', async () => {
    const response = await api.request('/api/meeting-types/missing-type/slots')

    expect(response.status).toBe(404)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual(notFoundBody)
    expect(response.body).not.toHaveProperty('fieldErrors')
    expectOpenApiResponse(response, getSlotsOperation('missing-type'))
  })

  it('не проверяет формат id при поиске Слотов', async () => {
    const response = await api.request('/api/meeting-types/INVALID_ID/slots')

    expect(response.status).toBe(404)
    expect(response.body).toEqual(notFoundBody)
    expectOpenApiResponse(response, getSlotsOperation('INVALID_ID'))
  })

  it('описывает операции и модели в сгенерированной OpenAPI-спецификации', () => {
    const document = loadProjectOpenApiDocument()
    const paths = document.paths as Record<string, unknown>
    const onePath = paths['/api/meeting-types/{id}'] as Record<string, unknown>
    const slotsPath = paths['/api/meeting-types/{id}/slots'] as Record<string, unknown>
    const getOne = onePath.get as { responses?: Record<string, unknown> }
    const getSlots = slotsPath.get as { responses?: Record<string, unknown> }

    expect(Object.keys(getOne.responses ?? {}).sort()).toEqual(['200', '404'])
    expect(Object.keys(getSlots.responses ?? {}).sort()).toEqual(['200', '404'])
    expect(document.components).toMatchObject({
      schemas: {
        Slot: expect.objectContaining({ type: 'object' }),
        WorkingHours: expect.objectContaining({ type: 'object' }),
        BookingWindow: expect.objectContaining({ type: 'object' }),
        DaySlots: expect.objectContaining({ type: 'object' }),
        SlotsResponse: expect.objectContaining({ type: 'object' }),
      },
    })
  })
})
