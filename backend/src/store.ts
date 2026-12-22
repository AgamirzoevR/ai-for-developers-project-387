export interface MeetingType {
  id: string
  title: string
  description: string
  durationMinutes: number
}

export interface Reservation {
  id: string
  meetingType: {
    id: string
    title: string
  }
  start: Date
  end: Date
  guest: {
    name: string
    email: string
    comment: string
  }
}

export interface Store {
  meetingTypes: Map<string, MeetingType>
  reservations: Reservation[]
}

export function createInMemoryStore(): Store {
  return {
    meetingTypes: new Map(),
    reservations: [],
  }
}
