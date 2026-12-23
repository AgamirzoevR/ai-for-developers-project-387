import { lazy, Suspense } from 'react'
import { Link, Outlet, Route, Routes, useLocation } from 'react-router'
import { ThemeToggle } from '@/components/ThemeToggle'
import { HomePage } from '@/pages/HomePage'

const BookingPage = lazy(() =>
  import('@/pages/BookingPage').then((module) => ({ default: module.BookingPage })),
)
const MeetingTypePage = lazy(() =>
  import('@/pages/MeetingTypePage').then((module) => ({
    default: module.MeetingTypePage,
  })),
)
const NotFoundPage = lazy(() =>
  import('@/pages/NotFoundPage').then((module) => ({
    default: module.NotFoundPage,
  })),
)
const OwnerPage = lazy(() =>
  import('@/pages/OwnerPage').then((module) => ({ default: module.OwnerPage })),
)

function Layout() {
  const location = useLocation()

  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-b">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center justify-between px-4">
          <Link to="/" className="font-semibold">
            Запись на звонок
          </Link>
          <ThemeToggle />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-12">
        <div key={location.pathname} className="motion-safe:animate-enter">
          <Suspense fallback={<p className="text-muted-foreground">Загрузка…</p>}>
            <Outlet />
          </Suspense>
        </div>
      </main>
    </div>
  )
}

function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<HomePage />} />
        <Route path="book" element={<BookingPage />} />
        <Route path="book/:id" element={<MeetingTypePage />} />
        <Route path="owner" element={<OwnerPage />} />
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  )
}

export default App
