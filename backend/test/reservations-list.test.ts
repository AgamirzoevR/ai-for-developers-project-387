import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMeetingType } from './helpers/fixtures.js'
import { startTestApp, type TestApp } from './helpers/http.js'
import { expectOpenApiResponse } from './helpers/openapi.js'

const createReservationOperation = { method: 'POST', path: '/api/reservations' } as const
const listReservationsOperation = { method: 'GET', path: '/api/reservations' } as const
const uuidV4Pattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

async function createReservation(
  api: TestApp,
  options: {
    meetingTypeId?: string
    start: string
    guest?: { name: string; email: string; comment?: string }
  },
) {
  const response = await api.request('/api/reservations', {
    method: 'POST',
    json: {
      meetingTypeId: options.meetingTypeId ?? 'consultation-60',
      start: options.start,
      guest: options.guest ?? {
        name: 'Анна Петрова',
        email: 'anna@example.com',
        comment: 'Нужно обсудить сроки проекта',
      },
    },
  })
  expect(response.status).toBe(201)
  expectOpenApiResponse(response, createReservationOperation)
  return response.body as {
    id: string
    meetingType: { id: string; title: string }
    start: string
    end: string
    guest: { name: string; email: string; comment: string }
  }
}

describe('GET /api/reservations', () => {
  let api: TestApp
  let currentNow: Date

  beforeEach(async () => {
    currentNow = new Date('2026-12-21T05:00:00Z')
    api = await startTestApp({ now: () => currentNow })
  })

  afterEach(async () => {
    await api.close()
  })

  it('возвращает 200 и пустой массив, когда Предстоящих встреч нет', async () => {
    const response = await api.request('/api/reservations')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual([])
    expectOpenApiResponse(response, listReservationsOperation)
  })

  it('возвращает только Предстоящие встречи: start строго позже now', async () => {
    await createMeetingType(api, {
      id: 'half-hour',
      title: 'Полчаса',
      durationMinutes: 30,
    })
    await createReservation(api, {
      meetingTypeId: 'half-hour',
      start: '2026-12-21T06:00:00Z',
    })
    await createReservation(api, {
      meetingTypeId: 'half-hour',
      start: '2026-12-21T06:30:00Z',
    })
    await createReservation(api, {
      meetingTypeId: 'half-hour',
      start: '2026-12-21T07:00:00Z',
    })
    await createReservation(api, {
      meetingTypeId: 'half-hour',
      start: '2026-12-21T07:30:00Z',
    })

    currentNow = new Date('2026-12-21T06:45:00Z')
    const ongoingResponse = await api.request<Array<{ start: string }>>(
      '/api/reservations',
    )
    expect(ongoingResponse.status).toBe(200)
    expect(ongoingResponse.body.map((reservation) => reservation.start)).toEqual([
      '2026-12-21T07:00:00Z',
      '2026-12-21T07:30:00Z',
    ])
    expectOpenApiResponse(ongoingResponse, listReservationsOperation)

    currentNow = new Date('2026-12-21T07:00:00Z')
    const equalNowResponse = await api.request<Array<{ start: string }>>(
      '/api/reservations',
    )
    expect(equalNowResponse.status).toBe(200)
    expect(equalNowResponse.body.map((reservation) => reservation.start)).toEqual([
      '2026-12-21T07:30:00Z',
    ])
    expectOpenApiResponse(equalNowResponse, listReservationsOperation)

    currentNow = new Date('2026-12-21T08:00:00Z')
    const emptyResponse = await api.request('/api/reservations')
    expect(emptyResponse.status).toBe(200)
    expect(emptyResponse.body).toEqual([])
    expectOpenApiResponse(emptyResponse, listReservationsOperation)
  })

  it('сортирует Предстоящие встречи по возрастанию start независимо от порядка создания', async () => {
    await createMeetingType(api)
    await createReservation(api, { start: '2026-12-21T08:00:00Z' })
    await createReservation(api, { start: '2026-12-21T06:00:00Z' })
    await createReservation(api, { start: '2026-12-21T07:00:00Z' })

    const response = await api.request<Array<{ start: string }>>('/api/reservations')

    expect(response.status).toBe(200)
    expect(response.body.map((reservation) => reservation.start)).toEqual([
      '2026-12-21T06:00:00Z',
      '2026-12-21T07:00:00Z',
      '2026-12-21T08:00:00Z',
    ])
    expectOpenApiResponse(response, listReservationsOperation)
  })

  it('возвращает полную форму объектов Записи без авторизации', async () => {
    await createMeetingType(api)
    await createMeetingType(api, {
      id: 'intro-30',
      title: 'Знакомство',
      durationMinutes: 30,
    })
    const first = await createReservation(api, {
      start: '2026-12-21T06:00:00Z',
      guest: {
        name: '  Анна Петрова  ',
        email: '  Anna.Petrova@Example.COM  ',
        comment: '  Нужно обсудить сроки\nпроекта  ',
      },
    })
    const second = await createReservation(api, {
      meetingTypeId: 'intro-30',
      start: '2026-12-21T07:00:00Z',
      guest: {
        name: 'Иван',
        email: 'ivan@example.com',
      },
    })

    const response = await api.request('/api/reservations')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(first.id).toMatch(uuidV4Pattern)
    expect(second.id).toMatch(uuidV4Pattern)
    expect(response.body).toEqual([
      {
        id: first.id,
        meetingType: { id: 'consultation-60', title: 'Консультация' },
        start: '2026-12-21T06:00:00Z',
        end: '2026-12-21T07:00:00Z',
        guest: {
          name: 'Анна Петрова',
          email: 'Anna.Petrova@Example.COM',
          comment: 'Нужно обсудить сроки\nпроекта',
        },
      },
      {
        id: second.id,
        meetingType: { id: 'intro-30', title: 'Знакомство' },
        start: '2026-12-21T07:00:00Z',
        end: '2026-12-21T07:30:00Z',
        guest: {
          name: 'Иван',
          email: 'ivan@example.com',
          comment: '',
        },
      },
    ])
    expectOpenApiResponse(response, listReservationsOperation)
  })
})
