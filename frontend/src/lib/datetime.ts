export const OWNER_TIME_ZONE = 'Europe/Moscow'

export const monthGenitiveNames = [
  'января',
  'февраля',
  'марта',
  'апреля',
  'мая',
  'июня',
  'июля',
  'августа',
  'сентября',
  'октября',
  'ноября',
  'декабря',
]

export function formatTimeInZone(instant: string, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(instant))
  const hour = parts.find((part) => part.type === 'hour')?.value ?? ''
  const minute = parts.find((part) => part.type === 'minute')?.value ?? ''
  return `${hour}:${minute}`
}

export function formatReservationInterval(
  start: string,
  end: string,
  timeZone: string,
): string {
  const parts = new Intl.DateTimeFormat('ru-RU', {
    timeZone,
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
  }).formatToParts(new Date(start))
  const partValue = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? ''
  const year = Number(partValue('year'))
  const month = Number(partValue('month'))
  const day = Number(partValue('day'))
  const monthName = monthGenitiveNames[month - 1] ?? ''
  return `${day} ${monthName} ${year}, ${formatTimeInZone(start, timeZone)}\u2013${formatTimeInZone(end, timeZone)} (${timeZone})`
}
