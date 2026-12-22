import { HomeLink } from '@/components/HomeLink'

function NotFoundPage() {
  return (
    <>
      <title>Страница не найдена — Запись на звонок</title>
      <div className="flex flex-col gap-4">
        <h1 className="text-4xl font-semibold tracking-tight">Страница не найдена</h1>
        <div>
          <HomeLink />
        </div>
      </div>
    </>
  )
}

export { NotFoundPage }
