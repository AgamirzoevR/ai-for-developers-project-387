import {
  ArrowRight,
  CalendarDays,
  CircleCheck,
  ListChecks,
  type LucideIcon,
} from 'lucide-react'
import { Link } from 'react-router'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader } from '@/components/ui/card'

type Step = {
  number: string
  title: string
  description: string
  Icon: LucideIcon
}

const steps: Step[] = [
  {
    number: '1',
    title: 'Выберите тип встречи',
    description: 'В каталоге видны название, описание и длительность каждого типа.',
    Icon: ListChecks,
  },
  {
    number: '2',
    title: 'Выберите день и слот',
    description:
      'Календарь показывает ближайшие 14 дней. Слот длится столько же, сколько выбранный тип встречи.',
    Icon: CalendarDays,
  },
  {
    number: '3',
    title: 'Запишитесь',
    description:
      'Регистрация не нужна. Если время уже занято, вы увидите понятное сообщение.',
    Icon: CircleCheck,
  },
]

function HomePage() {
  return (
    <>
      <title>Запись на звонок</title>
      <div className="flex flex-col gap-12">
        <div className="flex flex-col gap-4">
          <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
            Запишитесь на звонок без регистрации
          </h1>
          <p className="max-w-2xl text-lg text-muted-foreground">
            Выберите тип встречи, затем день и свободный слот на ближайшие 14 дней.
          </p>
          <div>
            <Button asChild size="lg" className="motion-reduce:transition-none motion-reduce:active:translate-y-0">
              <Link to="/book">
                Записаться на звонок
                <ArrowRight
                  aria-hidden="true"
                  className="motion-safe:transition-transform motion-safe:group-hover/button:translate-x-1"
                />
              </Link>
            </Button>
          </div>
        </div>

        <section className="flex flex-col gap-6">
          <h2 className="text-2xl font-semibold tracking-tight">Как это работает</h2>
          <ol className="grid gap-4 md:grid-cols-3">
            {steps.map((step, index) => (
              <li
                key={step.title}
                className="motion-safe:animate-enter"
                style={{ animationDelay: `${index * 120}ms` }}
              >
                <Card className="h-full motion-safe:transition-transform motion-safe:hover:-translate-y-1">
                  <CardHeader>
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-medium text-muted-foreground tabular-nums">
                        {step.number}
                      </span>
                      <step.Icon aria-hidden="true" className="size-5 text-muted-foreground" />
                    </div>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    <h3 className="text-base font-semibold">{step.title}</h3>
                    <p className="text-sm text-muted-foreground">{step.description}</p>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </>
  )
}

export { HomePage }
