import { describe, expect, it } from 'vitest'
import {
  buildSlotsResponse,
  getDaySlotIntervals,
  getStartTimes,
  intervalsOverlap,
  isSlotAvailable,
  type TimeInterval,
} from '../src/slots.js'

function at(start: string, end: string): TimeInterval {
  return {
    start: new Date(`2026-12-21T${start}:00Z`),
    end: new Date(`2026-12-21T${end}:00Z`),
  }
}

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

describe('пересечение полуинтервалов', () => {
  it.each([
    ['частичное наложение 60 и 30 минут', '10:00', '11:00', '10:30', '11:00'],
    ['вложение короткого интервала в длинный', '10:30', '11:00', '10:00', '11:00'],
    ['вложение длинного интервала поверх короткого', '10:00', '12:00', '10:30', '11:00'],
    ['совпадение начала', '10:00', '11:00', '10:00', '10:30'],
    ['совпадение конца', '09:45', '10:30', '10:00', '10:30'],
    ['точное совпадение', '10:00', '11:00', '10:00', '11:00'],
    ['частичное наложение разных длительностей', '10:00', '11:00', '10:30', '11:15'],
  ])('находит пересечение: %s', (_label, startA, endA, startB, endB) => {
    expect(intervalsOverlap(at(startA, endA), at(startB, endB))).toBe(true)
    expect(intervalsOverlap(at(startB, endB), at(startA, endA))).toBe(true)
  })

  it.each([
    ['примыкание впритык до начала', '10:00', '11:00', '09:30', '10:00'],
    ['примыкание впритык после окончания', '10:00', '11:00', '11:00', '12:00'],
    ['примыкание разных длительностей', '10:30', '11:00', '11:00', '12:00'],
    ['непересекающиеся интервалы', '10:00', '11:00', '12:00', '13:00'],
  ])('не считает Конфликтом: %s', (_label, startA, endA, startB, endB) => {
    expect(intervalsOverlap(at(startA, endA), at(startB, endB))).toBe(false)
    expect(intervalsOverlap(at(startB, endB), at(startA, endA))).toBe(false)
  })
})

describe('сетка стартов и слоты дня', () => {
  it('для 60 минут даёт 9 стартов с 09:00 до 17:00 с шагом 60 минут', () => {
    expect(getStartTimes(60)).toEqual([540, 600, 660, 720, 780, 840, 900, 960, 1020])
  })

  it('для 30 минут даёт 18 стартов с 09:00 до 17:30 с шагом 30 минут', () => {
    const starts = getStartTimes(30)

    expect(starts).toHaveLength(18)
    expect(starts[0]).toBe(540)
    expect(starts.at(-1)).toBe(1050)
    for (let index = 1; index < starts.length; index += 1) {
      expect((starts[index] ?? 0) - (starts[index - 1] ?? 0)).toBe(30)
    }
    expect(starts.every((start) => start + 30 <= 1080)).toBe(true)
  })

  it('для 45 минут даёт старты с 09:00 до 17:15, последний Слот заканчивается в 18:00', () => {
    const starts = getStartTimes(45)

    expect(starts).toEqual([540, 585, 630, 675, 720, 765, 810, 855, 900, 945, 990, 1035])
    expect((starts.at(-1) ?? 0) + 45).toBe(1080)

    const intervals = getDaySlotIntervals('2026-12-21', 45)
    expect(intervals).toHaveLength(12)
    expect(intervals[0]).toEqual({
      start: new Date('2026-12-21T06:00:00Z'),
      end: new Date('2026-12-21T06:45:00Z'),
    })
    expect(intervals.at(-1)).toEqual({
      start: new Date('2026-12-21T14:15:00Z'),
      end: new Date('2026-12-21T15:00:00Z'),
    })
  })

  it('для 15 минут даёт 36 стартов с шагом 15 минут и окончанием не позже 18:00', () => {
    const starts = getStartTimes(15)

    expect(starts).toHaveLength(36)
    expect(starts[0]).toBe(540)
    expect(starts.at(-1)).toBe(1065)
    for (let index = 1; index < starts.length; index += 1) {
      expect((starts[index] ?? 0) - (starts[index - 1] ?? 0)).toBe(15)
    }
    expect(starts.every((start) => start + 15 <= 1080)).toBe(true)
  })

  it('для 540 минут даёт один старт в 09:00 на весь рабочий день', () => {
    expect(getStartTimes(540)).toEqual([540])
    expect(getDaySlotIntervals('2026-12-21', 540)).toEqual([
      {
        start: new Date('2026-12-21T06:00:00Z'),
        end: new Date('2026-12-21T15:00:00Z'),
      },
    ])
  })

  it('для 60 и 30 минут возвращает слоты дня с первым стартом в 09:00 и последним окончанием в 18:00', () => {
    const hourly = getDaySlotIntervals('2026-12-21', 60)
    expect(hourly).toHaveLength(9)
    expect(hourly[0]).toEqual({
      start: new Date('2026-12-21T06:00:00Z'),
      end: new Date('2026-12-21T07:00:00Z'),
    })
    expect(hourly.at(-1)).toEqual({
      start: new Date('2026-12-21T14:00:00Z'),
      end: new Date('2026-12-21T15:00:00Z'),
    })

    const halfHourly = getDaySlotIntervals('2026-12-21', 30)
    expect(halfHourly).toHaveLength(18)
    expect(halfHourly[0]).toEqual({
      start: new Date('2026-12-21T06:00:00Z'),
      end: new Date('2026-12-21T06:30:00Z'),
    })
    expect(halfHourly.at(-1)).toEqual({
      start: new Date('2026-12-21T14:30:00Z'),
      end: new Date('2026-12-21T15:00:00Z'),
    })
  })

  it('не сдвигает сетку стартов в даты предполагаемого перехода на летнее время', () => {
    expect(getDaySlotIntervals('2026-03-30', 60)[0]?.start).toEqual(
      new Date('2026-03-30T06:00:00Z'),
    )
    expect(getDaySlotIntervals('2026-10-26', 60)[0]?.start).toEqual(
      new Date('2026-10-26T06:00:00Z'),
    )
  })
})

describe('слоты Окна записи', () => {
  it('возвращает полное Окно записи для 60 минут в понедельник 21.12.2026 10:15 по Москве', () => {
    const response = buildSlotsResponse({
      now: new Date('2026-12-21T07:15:00Z'),
      durationMinutes: 60,
      reservations: [],
    })

    const fullDay = (date: string) => ({
      date,
      slots: expectedHourlySlots(date, workingDayLocalStarts),
    })

    expect(response).toEqual({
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
    expect(response.days.map((day) => day.date)).toEqual(bookingWindowDates)
  })

  it('для 30 минут в понедельник 21.12.2026 10:15 по Москве первым доступен Слот 10:30', () => {
    const response = buildSlotsResponse({
      now: new Date('2026-12-21T07:15:00Z'),
      durationMinutes: 30,
      reservations: [],
    })

    expect(response.days[0]?.slots[0]).toEqual({
      start: '2026-12-21T07:30:00Z',
      end: '2026-12-21T08:00:00Z',
    })
    expect(response.days[0]?.slots.at(-1)).toEqual({
      start: '2026-12-21T14:30:00Z',
      end: '2026-12-21T15:00:00Z',
    })
    expect(response.days[0]?.slots).toHaveLength(15)
  })

  it('исключает старт, равный «сейчас», и включает старт строго позже', () => {
    const exactHour = buildSlotsResponse({
      now: new Date('2026-12-21T07:00:00Z'),
      durationMinutes: 60,
      reservations: [],
    })
    expect(exactHour.days[0]?.slots[0]).toEqual({
      start: '2026-12-21T08:00:00Z',
      end: '2026-12-21T09:00:00Z',
    })

    const exactWorkStart = buildSlotsResponse({
      now: new Date('2026-12-21T06:00:00Z'),
      durationMinutes: 60,
      reservations: [],
    })
    expect(exactWorkStart.days[0]?.slots[0]).toEqual({
      start: '2026-12-21T07:00:00Z',
      end: '2026-12-21T08:00:00Z',
    })

    const justBeforeWorkStart = buildSlotsResponse({
      now: new Date('2026-12-21T05:59:59Z'),
      durationMinutes: 60,
      reservations: [],
    })
    expect(justBeforeWorkStart.days[0]?.slots[0]).toEqual({
      start: '2026-12-21T06:00:00Z',
      end: '2026-12-21T07:00:00Z',
    })

    const exactHalfHour = buildSlotsResponse({
      now: new Date('2026-12-21T07:30:00Z'),
      durationMinutes: 30,
      reservations: [],
    })
    expect(exactHalfHour.days[0]?.slots[0]).toEqual({
      start: '2026-12-21T08:00:00Z',
      end: '2026-12-21T08:30:00Z',
    })
  })

  it('сдвигает Окно записи на следующие сутки в 21:00 UTC', () => {
    const endOfDay = buildSlotsResponse({
      now: new Date('2026-12-21T20:59:59Z'),
      durationMinutes: 60,
      reservations: [],
    })
    expect(endOfDay.bookingWindow).toEqual({
      startDate: '2026-12-21',
      endDate: '2027-01-03',
    })
    expect(endOfDay.days).toHaveLength(14)
    expect(endOfDay.days[0]?.date).toBe('2026-12-21')
    expect(endOfDay.days.at(-1)?.date).toBe('2027-01-03')
    expect(endOfDay.days[0]?.slots).toEqual([])

    const nextDay = buildSlotsResponse({
      now: new Date('2026-12-21T21:00:00Z'),
      durationMinutes: 60,
      reservations: [],
    })
    expect(nextDay.bookingWindow).toEqual({
      startDate: '2026-12-22',
      endDate: '2027-01-04',
    })
    expect(nextDay.days).toHaveLength(14)
    expect(nextDay.days[0]?.date).toBe('2026-12-22')
    expect(nextDay.days.at(-1)?.date).toBe('2027-01-04')
    expect(nextDay.days.some((day) => day.date === '2026-12-21')).toBe(false)
    expect(nextDay.days[0]?.slots[0]).toEqual({
      start: '2026-12-22T06:00:00Z',
      end: '2026-12-22T07:00:00Z',
    })
  })

  it('исключает Слоты, пересекающиеся с существующими Записями, но оставляет примыкающие впритык', () => {
    const response = buildSlotsResponse({
      now: new Date('2026-12-21T05:00:00Z'),
      durationMinutes: 60,
      reservations: [
        {
          start: new Date('2026-12-21T07:00:00Z'),
          end: new Date('2026-12-21T07:30:00Z'),
        },
        {
          start: new Date('2026-12-21T08:00:00Z'),
          end: new Date('2026-12-21T09:00:00Z'),
        },
      ],
    })

    expect(response.days[0]?.slots).toEqual(
      expectedHourlySlots('2026-12-21', [9, 12, 13, 14, 15, 16, 17]),
    )
  })

  it('возвращает все 14 дней с пустыми slots, если свободных Слотов нет во всём Окне', () => {
    const response = buildSlotsResponse({
      now: new Date('2026-12-21T05:00:00Z'),
      durationMinutes: 60,
      reservations: [
        {
          start: new Date('2026-12-20T21:00:00Z'),
          end: new Date('2027-01-03T21:00:00Z'),
        },
      ],
    })

    expect(response.days).toHaveLength(14)
    expect(response.days.every((day) => day.slots.length === 0)).toBe(true)
  })
})

describe('допустимость старта Слота', () => {
  const now = new Date('2026-12-21T05:00:00Z')

  it('принимает старт на сетке внутри Окна записи и Рабочих часов строго позже «сейчас»', () => {
    expect(
      isSlotAvailable({
        now,
        start: new Date('2026-12-21T06:00:00Z'),
        durationMinutes: 60,
      }),
    ).toBe(true)
    expect(
      isSlotAvailable({
        now,
        start: new Date('2027-01-01T07:00:00Z'),
        durationMinutes: 60,
      }),
    ).toBe(true)
  })

  it('отклоняет выходной, время вне Рабочих часов, не-сетку, границы Окна и «сейчас»', () => {
    const cases = [
      { start: new Date('2026-12-26T07:00:00Z'), durationMinutes: 60 },
      {
        now: new Date('2026-12-21T04:00:00Z'),
        start: new Date('2026-12-21T05:00:00Z'),
        durationMinutes: 60,
      },
      { start: new Date('2026-12-21T15:00:00Z'), durationMinutes: 60 },
      { start: new Date('2026-12-21T06:30:00Z'), durationMinutes: 60 },
      { start: new Date('2027-01-04T07:00:00Z'), durationMinutes: 60 },
      { start: new Date('2026-12-21T14:00:00Z'), durationMinutes: 120 },
      {
        now: new Date('2026-12-21T06:00:00Z'),
        start: new Date('2026-12-21T06:00:00Z'),
        durationMinutes: 60,
      },
      {
        now: new Date('2026-12-21T07:00:00Z'),
        start: new Date('2026-12-21T06:00:00Z'),
        durationMinutes: 60,
      },
    ]

    for (const testCase of cases) {
      expect(
        isSlotAvailable({
          now: testCase.now ?? now,
          start: testCase.start,
          durationMinutes: testCase.durationMinutes,
        }),
      ).toBe(false)
    }
  })
})
