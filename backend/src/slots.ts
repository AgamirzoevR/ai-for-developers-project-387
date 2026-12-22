import {
  BOOKING_WINDOW_DAYS,
  MINUTE_MS,
  TIME_ZONE,
  addDays,
  formatCanonicalInstant,
  getBookingWindow,
  getDayOfWeek,
  moscowTimeToUtc,
  toMoscowDateString,
  type BookingWindow,
} from './time.js'

export interface Slot {
  start: string
  end: string
}

export interface WorkingHours {
  weekdays: string[]
  startTime: string
  endTime: string
}

export interface DaySlots {
  date: string
  slots: Slot[]
}

export interface SlotsResponse {
  timeZone: string
  workingHours: WorkingHours
  bookingWindow: BookingWindow
  days: DaySlots[]
}

export interface TimeInterval {
  start: Date
  end: Date
}

export interface BuildSlotsResponseInput {
  now: Date
  durationMinutes: number
  reservations: ReadonlyArray<TimeInterval>
}

const WORK_START_MINUTES = 9 * 60
const WORK_END_MINUTES = 18 * 60
const WORKING_DAYS_OF_WEEK = new Set([1, 2, 3, 4, 5])
const WORKING_WEEKDAYS = ['mon', 'tue', 'wed', 'thu', 'fri']
const WORK_START_TIME = '09:00'
const WORK_END_TIME = '18:00'

export function intervalsOverlap(a: TimeInterval, b: TimeInterval): boolean {
  return a.start.getTime() < b.end.getTime() && b.start.getTime() < a.end.getTime()
}

export function getStartTimes(durationMinutes: number): number[] {
  if (durationMinutes <= 0) {
    return []
  }

  const starts: number[] = []
  for (
    let start = WORK_START_MINUTES;
    start + durationMinutes <= WORK_END_MINUTES;
    start += durationMinutes
  ) {
    starts.push(start)
  }
  return starts
}

export function getDaySlotIntervals(
  date: string,
  durationMinutes: number,
): TimeInterval[] {
  return getStartTimes(durationMinutes).map((startMinutes) => {
    const start = moscowTimeToUtc(
      date,
      Math.floor(startMinutes / 60),
      startMinutes % 60,
    )
    return {
      start,
      end: new Date(start.getTime() + durationMinutes * MINUTE_MS),
    }
  })
}

function isWorkingDay(date: string): boolean {
  return WORKING_DAYS_OF_WEEK.has(getDayOfWeek(date))
}

export interface IsSlotAvailableInput {
  now: Date
  start: Date
  durationMinutes: number
}

export function isSlotAvailable(input: IsSlotAvailableInput): boolean {
  const { now, start, durationMinutes } = input
  if (start.getTime() <= now.getTime()) {
    return false
  }

  const bookingWindow = getBookingWindow(now)
  const localDate = toMoscowDateString(start)
  if (localDate < bookingWindow.startDate || localDate > bookingWindow.endDate) {
    return false
  }
  if (!isWorkingDay(localDate)) {
    return false
  }

  return getDaySlotIntervals(localDate, durationMinutes).some(
    (interval) => interval.start.getTime() === start.getTime(),
  )
}

export function buildSlotsResponse(input: BuildSlotsResponseInput): SlotsResponse {
  const { now, durationMinutes, reservations } = input
  const bookingWindow = getBookingWindow(now)
  const nowTime = now.getTime()
  const days: DaySlots[] = []

  for (let offset = 0; offset < BOOKING_WINDOW_DAYS; offset += 1) {
    const date = addDays(bookingWindow.startDate, offset)
    if (!isWorkingDay(date)) {
      days.push({ date, slots: [] })
      continue
    }

    const slots: Slot[] = []
    for (const interval of getDaySlotIntervals(date, durationMinutes)) {
      if (interval.start.getTime() <= nowTime) {
        continue
      }
      if (reservations.some((reservation) => intervalsOverlap(interval, reservation))) {
        continue
      }
      slots.push({
        start: formatCanonicalInstant(interval.start),
        end: formatCanonicalInstant(interval.end),
      })
    }
    days.push({ date, slots })
  }

  return {
    timeZone: TIME_ZONE,
    workingHours: {
      weekdays: [...WORKING_WEEKDAYS],
      startTime: WORK_START_TIME,
      endTime: WORK_END_TIME,
    },
    bookingWindow,
    days,
  }
}
