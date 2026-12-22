import { describe, expect, it } from 'vitest'
import { buildApp } from '../src/app.js'

describe('buildApp test seams', () => {
  it('uses the system clock by default', async () => {
    const app = buildApp()
    try {
      const before = Date.now()
      const now = app.now()
      const after = Date.now()

      expect(now).toBeInstanceOf(Date)
      expect(now.getTime()).toBeGreaterThanOrEqual(before)
      expect(now.getTime()).toBeLessThanOrEqual(after)
    } finally {
      await app.close()
    }
  })

  it('uses the injected clock', async () => {
    const fixed = new Date('2026-12-21T05:00:00Z')
    const app = buildApp({ now: () => fixed })

    try {
      expect(app.now()).toBe(fixed)
      expect(app.now()).toBe(fixed)
    } finally {
      await app.close()
    }
  })

  it('creates an isolated in-memory store per app instance', async () => {
    const first = buildApp()
    const second = buildApp()

    try {
      expect(first.store).not.toBe(second.store)
      expect(first.store.meetingTypes).not.toBe(second.store.meetingTypes)
      expect(first.store.reservations).not.toBe(second.store.reservations)

      first.store.meetingTypes.set('intro-call', {
        id: 'intro-call',
        title: 'Intro call',
        description: '',
        durationMinutes: 30,
      })
      first.store.reservations.push({
        id: '3f2a9c1e-7b4d-4e8a-9c0f-1a2b3c4d5e6f',
        meetingType: { id: 'intro-call', title: 'Intro call' },
        start: new Date('2026-12-21T07:00:00Z'),
        end: new Date('2026-12-21T07:30:00Z'),
        guest: { name: 'Анна Петрова', email: 'anna@example.com', comment: '' },
      })

      expect(second.store.meetingTypes.size).toBe(0)
      expect(second.store.reservations).toEqual([])
    } finally {
      await first.close()
      await second.close()
    }
  })
})
