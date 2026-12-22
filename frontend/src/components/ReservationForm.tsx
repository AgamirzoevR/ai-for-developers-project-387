import type { FormEvent } from 'react'
import type { Slot } from '@/api/generated'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { formatReservationInterval } from '@/lib/datetime'
import { inputClassName } from '@/lib/styles'

export type GuestField = 'name' | 'email' | 'comment'
export type GuestValues = Record<GuestField, string>
export type GuestFieldErrors = Partial<Record<GuestField, string>>

interface ReservationFormProps {
  slot: Slot | undefined
  timeZone: string
  values: GuestValues
  fieldErrors: GuestFieldErrors
  generalError: string | null
  isSubmitting: boolean
  onFieldChange: (field: GuestField, value: string) => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
}

function ReservationForm({
  slot,
  timeZone,
  values,
  fieldErrors,
  generalError,
  isSubmitting,
  onFieldChange,
  onSubmit,
}: ReservationFormProps) {
  return (
    <Card>
      <CardHeader>
        <h3 className="font-heading text-base leading-snug font-medium">Данные Гостя</h3>
        {slot && (
          <p className="text-sm text-muted-foreground">
            Выбрано: {formatReservationInterval(slot.start, slot.end, timeZone)}
          </p>
        )}
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
          <div className="flex flex-col gap-1.5">
            <label htmlFor="reservation-guest-name" className="text-sm font-medium">
              Имя
            </label>
            <input
              id="reservation-guest-name"
              name="name"
              type="text"
              autoComplete="name"
              className={inputClassName}
              value={values.name}
              onChange={(event) => onFieldChange('name', event.target.value)}
              aria-invalid={fieldErrors.name ? true : undefined}
              aria-describedby={
                fieldErrors.name ? 'reservation-guest-name-error' : undefined
              }
            />
            {fieldErrors.name && (
              <p id="reservation-guest-name-error" className="text-sm text-destructive">
                {fieldErrors.name}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="reservation-guest-email" className="text-sm font-medium">
              Email
            </label>
            <input
              id="reservation-guest-email"
              name="email"
              type="text"
              inputMode="email"
              autoComplete="email"
              className={inputClassName}
              value={values.email}
              onChange={(event) => onFieldChange('email', event.target.value)}
              aria-invalid={fieldErrors.email ? true : undefined}
              aria-describedby={
                fieldErrors.email ? 'reservation-guest-email-error' : undefined
              }
            />
            {fieldErrors.email && (
              <p
                id="reservation-guest-email-error"
                className="text-sm text-destructive"
              >
                {fieldErrors.email}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="reservation-guest-comment"
              className="text-sm font-medium"
            >
              Комментарий
            </label>
            <textarea
              id="reservation-guest-comment"
              name="comment"
              rows={4}
              className={inputClassName}
              value={values.comment}
              onChange={(event) => onFieldChange('comment', event.target.value)}
              aria-invalid={fieldErrors.comment ? true : undefined}
              aria-describedby={
                fieldErrors.comment ? 'reservation-guest-comment-error' : undefined
              }
            />
            {fieldErrors.comment && (
              <p
                id="reservation-guest-comment-error"
                className="text-sm text-destructive"
              >
                {fieldErrors.comment}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={isSubmitting}>
              Записаться
            </Button>
            {generalError && (
              <p role="alert" className="text-sm text-destructive">
                {generalError}
              </p>
            )}
          </div>
        </form>
      </CardContent>
    </Card>
  )
}

export { ReservationForm }
