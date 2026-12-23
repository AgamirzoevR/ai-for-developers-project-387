import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { client } from '@/api/client'
import {
  createMeetingType,
  deleteReservation,
  listReservations,
  type Reservation,
} from '@/api/generated'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { OWNER_TIME_ZONE, formatReservationInterval } from '@/lib/datetime'
import { extractFieldErrors, readErrorMessage } from '@/lib/guards'
import { inputClassName, linkClassName } from '@/lib/styles'

type FieldName = 'id' | 'title' | 'description' | 'durationMinutes'
type FormValues = Record<FieldName, string>
type FieldErrors = Partial<Record<FieldName, string>>

const emptyValues: FormValues = {
  id: '',
  title: '',
  description: '',
  durationMinutes: '',
}

type ReservationsState =
  | { status: 'loading' }
  | { status: 'error' }
  | { status: 'loaded'; reservations: Reservation[] }

const fieldNameMap = new Map<string, FieldName>([
  ['id', 'id'],
  ['title', 'title'],
  ['description', 'description'],
  ['durationMinutes', 'durationMinutes'],
])
const createErrorMessage = 'Не удалось создать тип встречи. Попробуйте ещё раз позже.'
const loadReservationsErrorMessage = 'Не удалось загрузить данные. Попробуйте ещё раз.'
const cancelReservationErrorMessage =
  'Не удалось отменить встречу. Проверьте соединение и попробуйте ещё раз.'

function readCancelReservationErrorMessage(
  status: number | undefined,
  error: unknown,
): string {
  if (status === 404) {
    return 'Не удалось отменить встречу: запись не найдена. Возможно, её уже отменили.'
  }
  if (status === 409) {
    return 'Не удалось отменить встречу: встреча уже началась или прошла.'
  }
  if (status === undefined) {
    return cancelReservationErrorMessage
  }
  return readErrorMessage(error) ?? cancelReservationErrorMessage
}

function ReservationsListBlock() {
  const [state, setState] = useState<ReservationsState>({ status: 'loading' })
  const [requestId, setRequestId] = useState(0)
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [cancellingId, setCancellingId] = useState<string | null>(null)
  const [cancelError, setCancelError] = useState<string | null>(null)
  const cancellingRef = useRef<string | null>(null)

  useEffect(() => {
    let cancelled = false

    async function loadReservations() {
      try {
        const result = await listReservations({ client })
        if (cancelled) {
          return
        }
        if (result.data !== undefined) {
          setState({ status: 'loaded', reservations: result.data })
        } else {
          setState({ status: 'error' })
        }
      } catch {
        if (!cancelled) {
          setState({ status: 'error' })
        }
      }
    }

    void loadReservations()

    return () => {
      cancelled = true
    }
  }, [requestId])

  function handleReload() {
    setState({ status: 'loading' })
    setConfirmingId(null)
    setCancelError(null)
    setRequestId((value) => value + 1)
  }

  async function handleConfirmCancel(id: string) {
    if (cancellingRef.current !== null) {
      return
    }
    cancellingRef.current = id
    setCancellingId(id)
    setCancelError(null)

    try {
      const result = await deleteReservation({ client, path: { id } })
      if (result.error === undefined) {
        setState((current) =>
          current.status === 'loaded'
            ? {
                status: 'loaded',
                reservations: current.reservations.filter(
                  (reservation) => reservation.id !== id,
                ),
              }
            : current,
        )
        setConfirmingId(null)
        setCancelError(null)
      } else {
        setCancelError(
          readCancelReservationErrorMessage(result.response?.status, result.error),
        )
      }
    } catch (error) {
      setCancelError(readCancelReservationErrorMessage(undefined, error))
    } finally {
      cancellingRef.current = null
      setCancellingId(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <h2 className="font-heading text-base leading-snug font-medium">
            Предстоящие встречи
          </h2>
          {state.status === 'loaded' && (
            <Button type="button" variant="outline" size="sm" onClick={handleReload}>
              Обновить
            </Button>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {state.status === 'loading' && (
          <p className="text-muted-foreground">Загрузка…</p>
        )}

        {state.status === 'error' && (
          <div role="alert" className="flex flex-col items-start gap-4">
            <p>{loadReservationsErrorMessage}</p>
            <Button type="button" onClick={handleReload}>
              Повторить
            </Button>
          </div>
        )}

        {state.status === 'loaded' && (
          <div className="flex flex-col gap-4">
            {cancelError && (
              <p role="alert" className="text-sm text-destructive">
                {cancelError}
              </p>
            )}
            {state.reservations.length === 0 ? (
              <div className="flex flex-col gap-1.5">
                <h3 className="font-heading text-base leading-snug font-medium">
                  Пока нет предстоящих встреч
                </h3>
                <p className="text-sm text-muted-foreground">
                  Когда гость запишется на звонок, встреча появится здесь.
                </p>
              </div>
            ) : (
              <ul className="flex flex-col gap-4">
                {state.reservations.map((reservation) => (
                  <li
                    key={reservation.id}
                    className="flex flex-col gap-3 border-b pb-4 last:border-b-0 last:pb-0"
                  >
                    <div className="flex flex-col gap-1">
                      <p className="text-sm font-medium">
                        {reservation.meetingType.title} ({reservation.meetingType.id})
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {formatReservationInterval(
                          reservation.start,
                          reservation.end,
                          OWNER_TIME_ZONE,
                        )}
                      </p>
                    </div>
                    <section className="flex flex-col gap-1">
                      <h3 className="font-heading text-sm leading-snug font-medium">
                        Данные Гостя
                      </h3>
                      <p>{reservation.guest.name}</p>
                      <p>{reservation.guest.email}</p>
                      {reservation.guest.comment !== '' && (
                        <p className="whitespace-pre-line">{reservation.guest.comment}</p>
                      )}
                    </section>
                    <div className="flex flex-wrap items-center gap-3">
                      {confirmingId === reservation.id ? (
                        <>
                          <Button
                            type="button"
                            variant="destructive"
                            size="sm"
                            disabled={cancellingId !== null}
                            onClick={() => void handleConfirmCancel(reservation.id)}
                          >
                            Да, отменить
                          </Button>
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={cancellingId !== null}
                            onClick={() => setConfirmingId(null)}
                          >
                            Нет
                          </Button>
                        </>
                      ) : (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={cancellingId !== null}
                          onClick={() => setConfirmingId(reservation.id)}
                        >
                          Отменить встречу
                        </Button>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function OwnerPage() {
  const [values, setValues] = useState<FormValues>(emptyValues)
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({})
  const [generalError, setGeneralError] = useState<string | null>(null)
  const [showSuccess, setShowSuccess] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  function setFieldValue(field: FieldName, value: string) {
    setValues((current) => ({ ...current, [field]: value }))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (isSubmitting) {
      return
    }

    setIsSubmitting(true)
    setShowSuccess(false)
    setGeneralError(null)
    setFieldErrors({})

    try {
      const result = await createMeetingType({
        client,
        body: {
          id: values.id,
          title: values.title,
          description: values.description,
          durationMinutes: Number(values.durationMinutes),
        },
      })

      if (result.error === undefined) {
        setValues(emptyValues)
        setShowSuccess(true)
        return
      }

      const status = result.response?.status
      const error: unknown = result.error

      if (status === 400 || status === 409) {
        const nextFieldErrors = extractFieldErrors(error, fieldNameMap)
        if (nextFieldErrors) {
          setFieldErrors(nextFieldErrors)
          return
        }
        const message = readErrorMessage(error)
        if (message !== null) {
          setGeneralError(message)
          return
        }
      }

      setGeneralError(createErrorMessage)
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <>
      <title>Страница владельца — Запись на звонок</title>
      <div className="flex flex-col gap-8">
        <div className="flex flex-col gap-4">
          <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
            Страница владельца
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Страница доступна без входа. Любой, кто знает её адрес, может создавать типы
            встреч и видеть данные гостей.
          </p>
          <nav aria-label="Навигация по страницам" className="flex flex-wrap gap-4">
            <Link to="/book" className={linkClassName}>
              Страница записи
            </Link>
            <Link to="/" className={linkClassName}>
              На главную
            </Link>
          </nav>
        </div>

        <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
          <Card>
            <CardHeader>
              <h2 className="font-heading text-base leading-snug font-medium">
                Новый тип встречи
              </h2>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-5">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="meeting-type-id" className="text-sm font-medium">
                    id
                  </label>
                  <input
                    id="meeting-type-id"
                    name="id"
                    type="text"
                    autoComplete="off"
                    className={inputClassName}
                    value={values.id}
                    onChange={(event) => setFieldValue('id', event.target.value)}
                    aria-invalid={fieldErrors.id ? true : undefined}
                    aria-describedby={
                      fieldErrors.id
                        ? 'meeting-type-id-hint meeting-type-id-error'
                        : 'meeting-type-id-hint'
                    }
                  />
                  <p id="meeting-type-id-hint" className="text-xs text-muted-foreground">
                    Строчные латинские буквы, цифры и дефис; например, intro-call
                  </p>
                  {fieldErrors.id && (
                    <p id="meeting-type-id-error" className="text-sm text-destructive">
                      {fieldErrors.id}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="meeting-type-title" className="text-sm font-medium">
                    Название
                  </label>
                  <input
                    id="meeting-type-title"
                    name="title"
                    type="text"
                    autoComplete="off"
                    className={inputClassName}
                    value={values.title}
                    onChange={(event) => setFieldValue('title', event.target.value)}
                    aria-invalid={fieldErrors.title ? true : undefined}
                    aria-describedby={
                      fieldErrors.title
                        ? 'meeting-type-title-hint meeting-type-title-error'
                        : 'meeting-type-title-hint'
                    }
                  />
                  <p id="meeting-type-title-hint" className="text-xs text-muted-foreground">
                    До 100 символов
                  </p>
                  {fieldErrors.title && (
                    <p id="meeting-type-title-error" className="text-sm text-destructive">
                      {fieldErrors.title}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="meeting-type-description" className="text-sm font-medium">
                    Описание (необязательно)
                  </label>
                  <textarea
                    id="meeting-type-description"
                    name="description"
                    rows={4}
                    className={inputClassName}
                    value={values.description}
                    onChange={(event) =>
                      setFieldValue('description', event.target.value)
                    }
                    aria-invalid={fieldErrors.description ? true : undefined}
                    aria-describedby={
                      fieldErrors.description
                        ? 'meeting-type-description-hint meeting-type-description-error'
                        : 'meeting-type-description-hint'
                    }
                  />
                  <p
                    id="meeting-type-description-hint"
                    className="text-xs text-muted-foreground"
                  >
                    Простой текст до 500 символов
                  </p>
                  {fieldErrors.description && (
                    <p
                      id="meeting-type-description-error"
                      className="text-sm text-destructive"
                    >
                      {fieldErrors.description}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label htmlFor="meeting-type-duration" className="text-sm font-medium">
                    Длительность, минут
                  </label>
                  <input
                    id="meeting-type-duration"
                    name="durationMinutes"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    className={inputClassName}
                    value={values.durationMinutes}
                    onChange={(event) =>
                      setFieldValue('durationMinutes', event.target.value)
                    }
                    aria-invalid={fieldErrors.durationMinutes ? true : undefined}
                    aria-describedby={
                      fieldErrors.durationMinutes
                        ? 'meeting-type-duration-hint meeting-type-duration-error'
                        : 'meeting-type-duration-hint'
                    }
                  />
                  <p
                    id="meeting-type-duration-hint"
                    className="text-xs text-muted-foreground"
                  >
                    Целое число от 15 до 540
                  </p>
                  {fieldErrors.durationMinutes && (
                    <p
                      id="meeting-type-duration-error"
                      className="text-sm text-destructive"
                    >
                      {fieldErrors.durationMinutes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button type="submit" disabled={isSubmitting}>
                    Создать тип встречи
                  </Button>
                  {generalError && (
                    <p role="alert" className="text-sm text-destructive">
                      {generalError}
                    </p>
                  )}
                  {showSuccess && (
                    <p role="status" className="text-sm font-medium">
                      Тип встречи создан
                    </p>
                  )}
                </div>
              </form>
            </CardContent>
          </Card>
          <ReservationsListBlock />
        </div>
      </div>
    </>
  )
}

export { OwnerPage }
