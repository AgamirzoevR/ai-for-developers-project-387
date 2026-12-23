import { randomUUID } from 'node:crypto'
import type { FastifyInstance } from 'fastify'
import {
  fieldValidationError,
  invalidRequestError,
  meetingTypeNotFoundError,
  reservationConflictError,
  reservationNotFoundError,
  reservationNotUpcomingError,
  slotNotAvailableError,
  type FieldError,
} from './errors.js'
import { intervalsOverlap, isSlotAvailable } from './slots.js'
import type { Reservation } from './store.js'
import {
  MINUTE_MS,
  formatCanonicalInstant,
  parseCanonicalUtcInstant,
} from './time.js'
import { isRecord } from './validation.js'

const fieldMessages = {
  meetingTypeId: 'Укажите id типа встречи',
  start: 'Укажите время начала в формате 2026-12-21T07:00:00Z',
  'guest.name': 'Укажите имя до 100 символов',
  'guest.email': 'Укажите email в формате name@example.com',
  'guest.comment': 'Комментарий должен быть строкой не длиннее 500 символов',
} as const

interface ValidatedGuest {
  name: string
  email: string
  comment: string
}

export interface ValidatedReservationInput {
  meetingTypeId: string
  start: Date
  guest: ValidatedGuest
}

export type ReservationValidationResult =
  | { ok: true; reservation: ValidatedReservationInput }
  | { ok: false; fieldErrors: FieldError[] }

function isValidEmail(email: string): boolean {
  if (email.length === 0 || email.length > 254 || /\s/.test(email)) {
    return false
  }

  const parts = email.split('@')
  if (parts.length !== 2) {
    return false
  }

  const [local, domain] = parts
  if (local === undefined || domain === undefined) {
    return false
  }
  if (local.length === 0 || domain.length === 0 || !domain.includes('.')) {
    return false
  }

  return domain.split('.').every((label) => label.length > 0)
}

export function validateCreateReservation(
  body: Record<string, unknown>,
): ReservationValidationResult {
  const fieldErrors: FieldError[] = []

  let meetingTypeId = ''
  const rawMeetingTypeId = body.meetingTypeId
  if (typeof rawMeetingTypeId !== 'string') {
    fieldErrors.push({ field: 'meetingTypeId', message: fieldMessages.meetingTypeId })
  } else {
    const trimmedId = rawMeetingTypeId.trim()
    if (trimmedId.length === 0) {
      fieldErrors.push({ field: 'meetingTypeId', message: fieldMessages.meetingTypeId })
    } else {
      meetingTypeId = trimmedId
    }
  }

  let start: Date | null = null
  const rawStart = body.start
  if (typeof rawStart === 'string') {
    start = parseCanonicalUtcInstant(rawStart)
  }
  if (start === null) {
    fieldErrors.push({ field: 'start', message: fieldMessages.start })
  }

  let name = ''
  let email = ''
  let comment = ''
  const rawGuest = body.guest
  if (!isRecord(rawGuest)) {
    fieldErrors.push({ field: 'guest.name', message: fieldMessages['guest.name'] })
    fieldErrors.push({ field: 'guest.email', message: fieldMessages['guest.email'] })
  } else {
    const rawName = rawGuest.name
    if (typeof rawName !== 'string') {
      fieldErrors.push({ field: 'guest.name', message: fieldMessages['guest.name'] })
    } else {
      const trimmedName = rawName.trim()
      if (trimmedName.length < 1 || trimmedName.length > 100) {
        fieldErrors.push({ field: 'guest.name', message: fieldMessages['guest.name'] })
      } else {
        name = trimmedName
      }
    }

    const rawEmail = rawGuest.email
    if (typeof rawEmail !== 'string') {
      fieldErrors.push({ field: 'guest.email', message: fieldMessages['guest.email'] })
    } else {
      const trimmedEmail = rawEmail.trim()
      if (!isValidEmail(trimmedEmail)) {
        fieldErrors.push({ field: 'guest.email', message: fieldMessages['guest.email'] })
      } else {
        email = trimmedEmail
      }
    }

    const rawComment = rawGuest.comment
    if (rawComment !== undefined) {
      if (typeof rawComment !== 'string') {
        fieldErrors.push({ field: 'guest.comment', message: fieldMessages['guest.comment'] })
      } else {
        const trimmedComment = rawComment.trim()
        if (trimmedComment.length > 500) {
          fieldErrors.push({
            field: 'guest.comment',
            message: fieldMessages['guest.comment'],
          })
        } else {
          comment = trimmedComment
        }
      }
    }
  }

  if (fieldErrors.length > 0 || start === null) {
    return { ok: false, fieldErrors }
  }

  return {
    ok: true,
    reservation: {
      meetingTypeId,
      start,
      guest: { name, email, comment },
    },
  }
}

function isUpcoming(start: Date, now: Date): boolean {
  return start.getTime() > now.getTime()
}

function toReservationResponse(reservation: Reservation) {
  return {
    id: reservation.id,
    meetingType: reservation.meetingType,
    start: formatCanonicalInstant(reservation.start),
    end: formatCanonicalInstant(reservation.end),
    guest: reservation.guest,
  }
}

export function registerReservationRoutes(app: FastifyInstance): void {
  app.get('/api/reservations', async () => {
    const now = app.now()
    return app.store.reservations
      .filter((reservation) => isUpcoming(reservation.start, now))
      .sort((first, second) => first.start.getTime() - second.start.getTime())
      .map(toReservationResponse)
  })

  app.post('/api/reservations', async (request, reply) => {
    const body: unknown = request.body
    if (!isRecord(body)) {
      return reply.code(400).send(invalidRequestError())
    }

    const validation = validateCreateReservation(body)
    if (!validation.ok) {
      return reply.code(400).send(fieldValidationError(validation.fieldErrors))
    }

    const input = validation.reservation
    const meetingType = app.store.meetingTypes.get(input.meetingTypeId)
    if (meetingType === undefined) {
      return reply.code(404).send(meetingTypeNotFoundError())
    }

    const now = app.now()
    if (
      !isSlotAvailable({
        now,
        start: input.start,
        durationMinutes: meetingType.durationMinutes,
      })
    ) {
      return reply.code(400).send(slotNotAvailableError())
    }

    const end = new Date(input.start.getTime() + meetingType.durationMinutes * MINUTE_MS)
    const interval = { start: input.start, end }
    if (
      app.store.reservations.some((reservation) =>
        intervalsOverlap(interval, reservation),
      )
    ) {
      return reply.code(409).send(reservationConflictError())
    }

    // The overlap check and insertion run synchronously without an await between
    // them, so concurrent requests cannot interleave in this single process.
    const reservation = {
      id: randomUUID(),
      meetingType: { id: meetingType.id, title: meetingType.title },
      start: input.start,
      end,
      guest: { ...input.guest },
    }
    app.store.reservations.push(reservation)

    return reply.code(201).send(toReservationResponse(reservation))
  })

  app.delete('/api/reservations/:id', async (request, reply) => {
    const { id } = request.params as { id: string }
    const index = app.store.reservations.findIndex((reservation) => reservation.id === id)
    const reservation = index === -1 ? undefined : app.store.reservations[index]
    if (reservation === undefined) {
      return reply.code(404).send(reservationNotFoundError())
    }

    if (!isUpcoming(reservation.start, app.now())) {
      return reply.code(409).send(reservationNotUpcomingError())
    }

    // The time check and removal run synchronously without an await between
    // them, so concurrent requests cannot interleave in this single process.
    app.store.reservations.splice(index, 1)
    return reply.code(204).send()
  })
}
