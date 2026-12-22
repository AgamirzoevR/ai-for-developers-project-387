import { Moon, Sun } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import {
  applyTheme,
  getInitialTheme,
  prefersReducedMotion,
  saveTheme,
  type Theme,
} from '@/lib/theme'

function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)

  useEffect(() => {
    applyTheme(theme)
  }, [theme])

  function handleToggle() {
    const nextTheme: Theme = theme === 'dark' ? 'light' : 'dark'
    const update = () => {
      applyTheme(nextTheme)
      saveTheme(nextTheme)
      setTheme(nextTheme)
    }

    if (typeof document.startViewTransition === 'function' && !prefersReducedMotion()) {
      document.startViewTransition(update)
    } else {
      update()
    }
  }

  const isDark = theme === 'dark'

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className="motion-reduce:transition-none motion-reduce:active:translate-y-0"
      aria-label={isDark ? 'Включить светлую тему' : 'Включить тёмную тему'}
      onClick={handleToggle}
    >
      {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
    </Button>
  )
}

export { ThemeToggle }
