import { expect } from 'vitest'
import type { TestApp } from './http.js'
import { expectOpenApiResponse } from './openapi.js'

const createMeetingTypeOperation = { method: 'POST', path: '/api/meeting-types' } as const

export interface MeetingTypeInput {
  id: string
  title: string
  description: string
  durationMinutes: number
}

export async function createMeetingType(
  api: TestApp,
  overrides: Partial<MeetingTypeInput> = {},
): Promise<MeetingTypeInput> {
  const body: MeetingTypeInput = {
    id: 'consultation-60',
    title: 'Консультация',
    description: 'Разбор задачи',
    durationMinutes: 60,
    ...overrides,
  }
  const response = await api.request<MeetingTypeInput>('/api/meeting-types', {
    method: 'POST',
    json: body,
  })
  expect(response.status).toBe(201)
  expectOpenApiResponse(response, createMeetingTypeOperation)
  return response.body
}
