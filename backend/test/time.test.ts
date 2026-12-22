import { describe, expect, it } from 'vitest'
import {
  BOOKING_WINDOW_DAYS,
  TIME_ZONE,
  addDays,
  formatCanonicalInstant,
  getBookingWindow,
  getDayOfWeek,
  moscowTimeToUtc,
  parseCanonicalUtcInstant,
  toMoscowDateString,
} from '../src/time.js'

describe('время и Europe/Moscow', () => {
  it('использует фиксированный Часовой пояс Europe/Moscow и Окно записи из 14 дней', () => {
    expect(TIME_ZONE).toBe('Europe/Moscow')
    expect(BOOKING_WINDOW_DAYS).toBe(14)
  })

  it('переводит момент UTC в календарную дату Europe/Moscow', () => {
    expect(toMoscowDateString(new Date('2026-12-21T20:59:59Z'))).toBe('2026-12-21')
    expect(toMoscowDateString(new Date('2026-12-21T21:00:00Z'))).toBe('2026-12-22')
  })

  it('сдвигает сутки и границы Окна записи в 00:00 по Europe/Moscow', () => {
    expect(getBookingWindow(new Date('2026-12-21T20:59:59Z'))).toEqual({
      startDate: '2026-12-21',
      endDate: '2027-01-03',
    })
    expect(getBookingWindow(new Date('2026-12-21T21:00:00Z'))).toEqual({
      startDate: '2026-12-22',
      endDate: '2027-01-04',
    })
  })

  it('строит Окно записи из 14 календарных дней, включая сегодняшний', () => {
    expect(getBookingWindow(new Date('2026-12-21T07:15:00Z'))).toEqual({
      startDate: '2026-12-21',
      endDate: '2027-01-03',
    })
    expect(addDays('2026-12-21', 13)).toBe('2027-01-03')
    expect(addDays('2027-01-03', 1)).toBe('2027-01-04')
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01')
  })

  it('определяет день недели по календарной дате', () => {
    expect(getDayOfWeek('2026-12-21')).toBe(1)
    expect(getDayOfWeek('2026-12-26')).toBe(6)
    expect(getDayOfWeek('2026-12-27')).toBe(0)
    expect(getDayOfWeek('2027-01-01')).toBe(5)
  })

  it('переводит локальное время Europe/Moscow в UTC со смещением +03:00', () => {
    expect(moscowTimeToUtc('2026-12-21', 9, 0)).toEqual(new Date('2026-12-21T06:00:00Z'))
    expect(moscowTimeToUtc('2026-12-21', 10, 15)).toEqual(new Date('2026-12-21T07:15:00Z'))
    expect(moscowTimeToUtc('2026-12-21', 18, 0)).toEqual(new Date('2026-12-21T15:00:00Z'))
  })

  it('не переходит на летнее время в марте и октябре', () => {
    expect(moscowTimeToUtc('2026-03-29', 9, 0)).toEqual(new Date('2026-03-29T06:00:00Z'))
    expect(moscowTimeToUtc('2026-03-30', 9, 0)).toEqual(new Date('2026-03-30T06:00:00Z'))
    expect(moscowTimeToUtc('2026-10-25', 9, 0)).toEqual(new Date('2026-10-25T06:00:00Z'))
    expect(moscowTimeToUtc('2026-10-26', 9, 0)).toEqual(new Date('2026-10-26T06:00:00Z'))
    expect(toMoscowDateString(new Date('2026-03-29T21:00:00Z'))).toBe('2026-03-30')
    expect(toMoscowDateString(new Date('2026-10-25T21:00:00Z'))).toBe('2026-10-26')
  })

  it('форматирует канонический момент UTC с секундами и Z без миллисекунд', () => {
    expect(formatCanonicalInstant(new Date('2026-12-21T07:00:00Z'))).toBe(
      '2026-12-21T07:00:00Z',
    )
    expect(formatCanonicalInstant(new Date('2027-01-03T14:00:00.000Z'))).toBe(
      '2027-01-03T14:00:00Z',
    )
  })

  it('разбирает канонический момент UTC и отклоняет несуществующие даты и другие форматы', () => {
    expect(parseCanonicalUtcInstant('2026-12-21T07:00:00Z')).toEqual(
      new Date('2026-12-21T07:00:00Z'),
    )
    expect(parseCanonicalUtcInstant('2028-02-29T23:59:59Z')).toEqual(
      new Date('2028-02-29T23:59:59Z'),
    )
    expect(parseCanonicalUtcInstant('2026-02-29T23:59:59Z')).toBeNull()
    expect(parseCanonicalUtcInstant('2026-04-31T10:00:00Z')).toBeNull()
    expect(parseCanonicalUtcInstant('2026-12-21T07:00:00.000Z')).toBeNull()
    expect(parseCanonicalUtcInstant('2026-12-21T07:00:00+00:00')).toBeNull()
    expect(parseCanonicalUtcInstant('2026-12-21T07:00Z')).toBeNull()
  })
})
