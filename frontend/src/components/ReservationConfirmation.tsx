import { Link } from 'react-router'
import type { Reservation } from '@/api/generated'
import { formatReservationInterval } from '@/lib/datetime'
import { linkClassName } from '@/lib/styles'

interface ReservationConfirmationProps {
  reservation: Reservation
  timeZone: string
}

function ReservationConfirmation({
  reservation,
  timeZone,
}: ReservationConfirmationProps) {
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <h2 className="text-2xl font-semibold tracking-tight">Вы записаны</h2>
        <p className="text-lg font-medium">{reservation.meetingType.title}</p>
        <p className="text-sm text-muted-foreground">
          {formatReservationInterval(reservation.start, reservation.end, timeZone)}
        </p>
      </div>

      <section className="flex flex-col gap-2">
        <h3 className="font-heading text-base leading-snug font-medium">Данные Гостя</h3>
        <p>{reservation.guest.name}</p>
        <p>{reservation.guest.email}</p>
        {reservation.guest.comment !== '' && (
          <p className="whitespace-pre-line">{reservation.guest.comment}</p>
        )}
      </section>

      <nav aria-label="Действия после записи" className="flex flex-wrap gap-4">
        <Link to="/book" className={linkClassName}>
          Записаться ещё раз
        </Link>
        <Link to="/" className={linkClassName}>
          На главную
        </Link>
      </nav>
    </div>
  )
}

export { ReservationConfirmation }
