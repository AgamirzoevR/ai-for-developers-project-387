import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { client } from '@/api/client'
import { listMeetingTypes, type MeetingType } from '@/api/generated'
import { HomeLink } from '@/components/HomeLink'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { linkClassName } from '@/lib/styles'

type CatalogState =
  | { status: 'loading' }
  | { status: 'loaded'; meetingTypes: MeetingType[] }
  | { status: 'error' }

function BookingPage() {
  const [state, setState] = useState<CatalogState>({ status: 'loading' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let cancelled = false

    async function loadCatalog() {
      try {
        const result = await listMeetingTypes({ client })
        if (cancelled) {
          return
        }
        if (result.data !== undefined) {
          setState({ status: 'loaded', meetingTypes: result.data })
        } else {
          setState({ status: 'error' })
        }
      } catch {
        if (!cancelled) {
          setState({ status: 'error' })
        }
      }
    }

    void loadCatalog()

    return () => {
      cancelled = true
    }
  }, [attempt])

  function handleRetry() {
    setState({ status: 'loading' })
    setAttempt((value) => value + 1)
  }

  return (
    <>
      <title>Запись — Запись на звонок</title>
      <div className="flex flex-col gap-8">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Запись</h1>

        {state.status === 'loading' && (
          <p className="text-muted-foreground">Загрузка…</p>
        )}

        {state.status === 'error' && (
          <div role="alert" className="flex flex-col items-start gap-4">
            <p>Не удалось загрузить данные. Попробуйте ещё раз.</p>
            <Button type="button" onClick={handleRetry}>
              Повторить
            </Button>
          </div>
        )}

        {state.status === 'loaded' &&
          (state.meetingTypes.length === 0 ? (
            <div className="flex flex-col gap-4">
              <h2 className="text-2xl font-semibold tracking-tight">Пока нет типов встреч</h2>
              <p className="text-muted-foreground">
                Владелец ещё не создал ни одного типа встречи. Загляните позже.
              </p>
              <div className="flex flex-wrap items-center gap-4">
                <Link to="/owner" className={linkClassName}>
                  Создать тип встречи
                </Link>
                <HomeLink />
              </div>
            </div>
          ) : (
            <ul className="flex flex-col gap-4">
              {state.meetingTypes.map((meetingType) => (
                <li key={meetingType.id}>
                  <Link
                    to={`/book/${meetingType.id}`}
                    className="block rounded-xl focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <Card className="h-full motion-safe:transition-transform motion-safe:hover:-translate-y-0.5">
                      <CardHeader>
                        <h2 className="font-heading text-lg leading-snug font-medium">
                          {meetingType.title}
                        </h2>
                      </CardHeader>
                      <CardContent className="flex flex-col gap-2">
                        {meetingType.description && (
                          <p className="text-sm whitespace-pre-line text-muted-foreground">
                            {meetingType.description}
                          </p>
                        )}
                        <p className="text-sm font-medium">
                          {meetingType.durationMinutes} минут
                        </p>
                      </CardContent>
                    </Card>
                  </Link>
                </li>
              ))}
            </ul>
          ))}
      </div>
    </>
  )
}

export { BookingPage }
