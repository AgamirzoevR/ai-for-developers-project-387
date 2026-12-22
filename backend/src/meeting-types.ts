import type { FastifyInstance } from 'fastify'
import {
  fieldValidationError,
  invalidRequestError,
  meetingTypeIdTakenError,
  meetingTypeNotFoundError,
  type FieldError,
} from './errors.js'
import { buildSlotsResponse } from './slots.js'
import type { MeetingType } from './store.js'
import { isRecord } from './validation.js'

const fieldMessages = {
  id: 'Укажите id из строчных латинских букв, цифр и дефиса (от 1 до 50 символов), например, intro-call',
  title: 'Укажите название одной строкой до 100 символов',
  description: 'Описание должно быть строкой не длиннее 500 символов',
  durationMinutes: 'Длительность должна быть целым числом минут от 15 до 540',
} as const

const idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const lineBreakPattern = /[\r\n]/

type ValidationResult =
  | { ok: true; meetingType: MeetingType }
  | { ok: false; fieldErrors: FieldError[] }

export function validateCreateMeetingType(body: Record<string, unknown>): ValidationResult {
  const fieldErrors: FieldError[] = []

  let id = ''
  const rawId = body.id
  if (typeof rawId !== 'string') {
    fieldErrors.push({ field: 'id', message: fieldMessages.id })
  } else {
    const trimmedId = rawId.trim()
    if (trimmedId.length < 1 || trimmedId.length > 50 || !idPattern.test(trimmedId)) {
      fieldErrors.push({ field: 'id', message: fieldMessages.id })
    } else {
      id = trimmedId
    }
  }

  let title = ''
  const rawTitle = body.title
  if (typeof rawTitle !== 'string') {
    fieldErrors.push({ field: 'title', message: fieldMessages.title })
  } else {
    const trimmedTitle = rawTitle.trim()
    if (
      lineBreakPattern.test(rawTitle) ||
      trimmedTitle.length < 1 ||
      trimmedTitle.length > 100
    ) {
      fieldErrors.push({ field: 'title', message: fieldMessages.title })
    } else {
      title = trimmedTitle
    }
  }

  let description = ''
  const rawDescription = body.description
  if (rawDescription !== undefined) {
    if (typeof rawDescription !== 'string') {
      fieldErrors.push({ field: 'description', message: fieldMessages.description })
    } else {
      const trimmedDescription = rawDescription.trim()
      if (trimmedDescription.length > 500) {
        fieldErrors.push({ field: 'description', message: fieldMessages.description })
      } else {
        description = trimmedDescription
      }
    }
  }

  let durationMinutes = 0
  const rawDurationMinutes = body.durationMinutes
  if (
    typeof rawDurationMinutes !== 'number' ||
    !Number.isInteger(rawDurationMinutes) ||
    rawDurationMinutes < 15 ||
    rawDurationMinutes > 540
  ) {
    fieldErrors.push({ field: 'durationMinutes', message: fieldMessages.durationMinutes })
  } else {
    durationMinutes = rawDurationMinutes
  }

  if (fieldErrors.length > 0) {
    return { ok: false, fieldErrors }
  }

  return {
    ok: true,
    meetingType: { id, title, description, durationMinutes },
  }
}

export function registerMeetingTypeRoutes(app: FastifyInstance): void {
  app.get('/api/meeting-types', async () => [...app.store.meetingTypes.values()])

  app.get<{ Params: { id: string } }>(
    '/api/meeting-types/:id',
    async (request, reply) => {
      const meetingType = app.store.meetingTypes.get(request.params.id)
      if (meetingType === undefined) {
        return reply.code(404).send(meetingTypeNotFoundError())
      }
      return meetingType
    },
  )

  app.get<{ Params: { id: string } }>(
    '/api/meeting-types/:id/slots',
    async (request, reply) => {
      const meetingType = app.store.meetingTypes.get(request.params.id)
      if (meetingType === undefined) {
        return reply.code(404).send(meetingTypeNotFoundError())
      }

      return buildSlotsResponse({
        now: app.now(),
        durationMinutes: meetingType.durationMinutes,
        reservations: app.store.reservations,
      })
    },
  )

  app.post('/api/meeting-types', async (request, reply) => {
    const body: unknown = request.body
    if (!isRecord(body)) {
      return reply.code(400).send(invalidRequestError())
    }

    const result = validateCreateMeetingType(body)
    if (!result.ok) {
      return reply.code(400).send(fieldValidationError(result.fieldErrors))
    }

    const { meetingType } = result
    if (app.store.meetingTypes.has(meetingType.id)) {
      return reply.code(409).send(meetingTypeIdTakenError())
    }

    app.store.meetingTypes.set(meetingType.id, meetingType)

    return reply.code(201).send(meetingType)
  })
}
