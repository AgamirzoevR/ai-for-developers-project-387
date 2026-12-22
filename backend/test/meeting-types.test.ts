import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createMeetingType } from './helpers/fixtures.js'
import { startTestApp, type TestApp } from './helpers/http.js'
import { expectOpenApiResponse, loadProjectOpenApiDocument } from './helpers/openapi.js'

const createMeetingTypeOperation = { method: 'POST', path: '/api/meeting-types' } as const
const listMeetingTypesOperation = { method: 'GET', path: '/api/meeting-types' } as const
const fixedNow = new Date('2026-12-21T05:00:00Z')

const fieldMessages = {
  id: 'Укажите id из строчных латинских букв, цифр и дефиса (от 1 до 50 символов), например, intro-call',
  title: 'Укажите название одной строкой до 100 символов',
  description: 'Описание должно быть строкой не длиннее 500 символов',
  durationMinutes: 'Длительность должна быть целым числом минут от 15 до 540',
} as const

type FieldName = keyof typeof fieldMessages

function validBody(overrides: Record<string, unknown> = {}) {
  return {
    id: 'consultation-60',
    title: 'Консультация',
    description: 'Разбор задачи',
    durationMinutes: 60,
    ...overrides,
  }
}

describe('POST /api/meeting-types', () => {
  let api: TestApp

  beforeEach(async () => {
    api = await startTestApp({ now: () => fixedNow })
  })

  afterEach(async () => {
    await api.close()
  })

  it('создаёт тип встречи и возвращает 201 с обрезанными значениями', async () => {
    const response = await api.request('/api/meeting-types', {
      method: 'POST',
      json: {
        id: '  consultation-60  ',
        title: '  Консультация  ',
        description: '  Разбор задачи  ',
        durationMinutes: 60,
        unknownField: 'игнорируется',
      },
    })

    expect(response.status).toBe(201)
    expect(response.body).toEqual({
      id: 'consultation-60',
      title: 'Консультация',
      description: 'Разбор задачи',
      durationMinutes: 60,
    })
    expectOpenApiResponse(response, createMeetingTypeOperation)
  })

  it.each([
    ['поле отсутствует', undefined],
    ['пустая строка', ''],
    ['только пробелы', '   \t\n  '],
  ])('сохраняет описание пустой строкой, если %s', async (_label, description) => {
    const response = await api.request('/api/meeting-types', {
      method: 'POST',
      json: validBody({ id: 'without-description', description }),
    })

    expect(response.status).toBe(201)
    expect(response.body).toEqual({
      id: 'without-description',
      title: 'Консультация',
      description: '',
      durationMinutes: 60,
    })
    expectOpenApiResponse(response, createMeetingTypeOperation)
  })

  it('принимает граничные значения полей и обрезает пробелы по краям', async () => {
    const cases = [
      {
        request: {
          id: 'a',
          title: 'x',
          description: 'y'.repeat(500),
          durationMinutes: 15,
        },
        expected: {
          id: 'a',
          title: 'x',
          description: 'y'.repeat(500),
          durationMinutes: 15,
        },
      },
      {
        request: {
          id: `${'a'.repeat(50)}`,
          title: `  ${'ж'.repeat(100)}  `,
          description: '  Первая строка\nвторая строка  ',
          durationMinutes: 540,
        },
        expected: {
          id: 'a'.repeat(50),
          title: 'ж'.repeat(100),
          description: 'Первая строка\nвторая строка',
          durationMinutes: 540,
        },
      },
      {
        request: {
          id: '  a-b-c-0  ',
          title: '  Название  ',
          description: '  <b>разметка</b>  ',
          durationMinutes: 30,
        },
        expected: {
          id: 'a-b-c-0',
          title: 'Название',
          description: '<b>разметка</b>',
          durationMinutes: 30,
        },
      },
    ]

    for (const testCase of cases) {
      const response = await api.request('/api/meeting-types', {
        method: 'POST',
        json: testCase.request,
      })

      expect(response.status).toBe(201)
      expect(response.body).toEqual(testCase.expected)
      expectOpenApiResponse(response, createMeetingTypeOperation)
    }
  })

  it.each<[string, Record<string, unknown>, FieldName]>([
    ['id отсутствует', { id: undefined }, 'id'],
    ['id не строка', { id: 123 }, 'id'],
    ['id пустой после обрезки', { id: '   ' }, 'id'],
    ['id длиннее 50 символов', { id: 'a'.repeat(51) }, 'id'],
    ['id с заглавными буквами', { id: 'Intro-call' }, 'id'],
    ['id с дефисом в начале', { id: '-intro' }, 'id'],
    ['id с дефисом в конце', { id: 'intro-' }, 'id'],
    ['id с двойным дефисом', { id: 'intro--call' }, 'id'],
    ['id с пробелом внутри', { id: 'intro call' }, 'id'],
    ['id с подчёркиванием', { id: 'intro_call' }, 'id'],
    ['id с кириллицей', { id: 'встреча' }, 'id'],
    ['title отсутствует', { title: undefined }, 'title'],
    ['title не строка', { title: 42 }, 'title'],
    ['title пустой после обрезки', { title: '  \t ' }, 'title'],
    ['title длиннее 100 символов', { title: 'а'.repeat(101) }, 'title'],
    ['title с переносом строки \\n', { title: 'Первая\nвторая' }, 'title'],
    ['title с переносом строки \\r', { title: 'Первая\rвторая' }, 'title'],
    ['description не строка (число)', { description: 123 }, 'description'],
    ['description не строка (null)', { description: null }, 'description'],
    ['description не строка (массив)', { description: ['текст'] }, 'description'],
    ['description длиннее 500 символов', { description: 'о'.repeat(501) }, 'description'],
    ['durationMinutes отсутствует', { durationMinutes: undefined }, 'durationMinutes'],
    ['durationMinutes не число', { durationMinutes: '60' }, 'durationMinutes'],
    ['durationMinutes дробное', { durationMinutes: 30.5 }, 'durationMinutes'],
    ['durationMinutes меньше 15', { durationMinutes: 14 }, 'durationMinutes'],
    ['durationMinutes больше 540', { durationMinutes: 541 }, 'durationMinutes'],
  ])('возвращает 400 VALIDATION_ERROR для поля: %s', async (_label, override, field) => {
    const response = await api.request('/api/meeting-types', {
      method: 'POST',
      json: validBody({ id: 'some-id', ...override }),
    })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Проверьте заполнение полей',
      fieldErrors: [{ field, message: fieldMessages[field] }],
    })
    expectOpenApiResponse(response, createMeetingTypeOperation)
  })

  it('возвращает ошибки всех полей в порядке id, title, description, durationMinutes', async () => {
    const response = await api.request('/api/meeting-types', {
      method: 'POST',
      json: {
        id: 'Плохой id',
        title: '',
        description: 5,
        durationMinutes: 30.5,
      },
    })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Проверьте заполнение полей',
      fieldErrors: [
        { field: 'id', message: fieldMessages.id },
        { field: 'title', message: fieldMessages.title },
        { field: 'description', message: fieldMessages.description },
        { field: 'durationMinutes', message: fieldMessages.durationMinutes },
      ],
    })
    expectOpenApiResponse(response, createMeetingTypeOperation)
  })

  it('возвращает 409 MEETING_TYPE_ID_TAKEN при повторе id после валидации', async () => {
    const created = await api.request('/api/meeting-types', {
      method: 'POST',
      json: validBody({ id: 'intro-call' }),
    })
    expect(created.status).toBe(201)
    expectOpenApiResponse(created, createMeetingTypeOperation)

    const duplicate = await api.request('/api/meeting-types', {
      method: 'POST',
      json: {
        id: '  intro-call  ',
        title: 'Другое название',
        description: 'Другое описание',
        durationMinutes: 30,
      },
    })

    expect(duplicate.status).toBe(409)
    expect(duplicate.body).toEqual({
      code: 'MEETING_TYPE_ID_TAKEN',
      message: 'Проверьте заполнение полей',
      fieldErrors: [
        { field: 'id', message: 'Тип встречи с таким id уже существует' },
      ],
    })
    expectOpenApiResponse(duplicate, createMeetingTypeOperation)
  })

  it('проверяет поля раньше повтора id', async () => {
    await createMeetingType(api, { id: 'intro-call' })

    const response = await api.request('/api/meeting-types', {
      method: 'POST',
      json: validBody({ id: 'intro-call', title: '', durationMinutes: 10 }),
    })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Проверьте заполнение полей',
      fieldErrors: [
        { field: 'title', message: fieldMessages.title },
        { field: 'durationMinutes', message: fieldMessages.durationMinutes },
      ],
    })
    expectOpenApiResponse(response, createMeetingTypeOperation)
  })

  it.each([
    ['невалидный JSON', '{ "id": "broken"'],
    ['пустое тело', ''],
    ['JSON-массив', '[]'],
    ['JSON-строка', '"text"'],
    ['JSON-число', '42'],
    ['JSON-булево', 'true'],
    ['JSON-null', 'null'],
  ])(
    'возвращает 400 VALIDATION_ERROR «Некорректный запрос» для тела: %s',
    async (_label, body) => {
      const response = await api.request('/api/meeting-types', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body,
      })

      expect(response.status).toBe(400)
      expect(response.body).toEqual({
        code: 'VALIDATION_ERROR',
        message: 'Некорректный запрос',
      })
      expectOpenApiResponse(response, createMeetingTypeOperation)
    },
  )

  it('возвращает 400 VALIDATION_ERROR «Некорректный запрос» без тела запроса', async () => {
    const response = await api.request('/api/meeting-types', { method: 'POST' })

    expect(response.status).toBe(400)
    expect(response.body).toEqual({
      code: 'VALIDATION_ERROR',
      message: 'Некорректный запрос',
    })
    expectOpenApiResponse(response, createMeetingTypeOperation)
  })

  it('описывает операцию и схемы в сгенерированной OpenAPI-спецификации', () => {
    const document = loadProjectOpenApiDocument()
    const paths = document.paths as Record<string, unknown>
    const pathItem = paths['/api/meeting-types'] as Record<string, unknown>
    const post = pathItem.post as { responses?: Record<string, unknown> }

    expect(Object.keys(post.responses ?? {}).sort()).toEqual(['201', '400', '409'])
    expect(document.components).toMatchObject({
      schemas: {
        CreateMeetingTypeRequest: expect.objectContaining({ type: 'object' }),
        MeetingType: expect.objectContaining({ type: 'object' }),
        ErrorResponse: expect.objectContaining({ type: 'object' }),
        FieldError: expect.objectContaining({ type: 'object' }),
      },
    })
  })
})

describe('GET /api/meeting-types', () => {
  let api: TestApp

  beforeEach(async () => {
    api = await startTestApp({ now: () => fixedNow })
  })

  afterEach(async () => {
    await api.close()
  })

  it('возвращает пустой каталог в виде JSON-массива []', async () => {
    const response = await api.request<unknown[]>('/api/meeting-types')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual([])
    expectOpenApiResponse(response, listMeetingTypesOperation)
  })

  it('возвращает типы встреч в порядке создания с полной формой объектов', async () => {
    const meetingTypes = [
      {
        id: 'intro-call',
        title: 'Знакомство',
        description: 'Обсудим задачу и сроки',
        durationMinutes: 30,
      },
      {
        id: 'consultation-60',
        title: 'Консультация',
        durationMinutes: 60,
      },
      {
        id: 'deep-dive',
        title: 'Подробный разбор',
        description: '  ',
        durationMinutes: 540,
      },
    ]

    for (const meetingType of meetingTypes) {
      const created = await api.request('/api/meeting-types', {
        method: 'POST',
        json: meetingType,
      })
      expect(created.status).toBe(201)
      expectOpenApiResponse(created, createMeetingTypeOperation)
    }

    const response = await api.request('/api/meeting-types')

    expect(response.status).toBe(200)
    expect(response.headers.get('content-type')).toContain('application/json')
    expect(response.body).toEqual([
      {
        id: 'intro-call',
        title: 'Знакомство',
        description: 'Обсудим задачу и сроки',
        durationMinutes: 30,
      },
      {
        id: 'consultation-60',
        title: 'Консультация',
        description: '',
        durationMinutes: 60,
      },
      {
        id: 'deep-dive',
        title: 'Подробный разбор',
        description: '',
        durationMinutes: 540,
      },
    ])
    expectOpenApiResponse(response, listMeetingTypesOperation)
  })

  it('добавляет новый тип встречи в конец каталога', async () => {
    for (const id of ['first-call', 'second-call', 'third-call']) {
      await createMeetingType(api, { id })
    }

    const response = await api.request<Array<{ id: string }>>('/api/meeting-types')

    expect(response.status).toBe(200)
    expect(response.body.map((meetingType) => meetingType.id)).toEqual([
      'first-call',
      'second-call',
      'third-call',
    ])
    expectOpenApiResponse(response, listMeetingTypesOperation)
  })

  it('описывает операцию GET в сгенерированной OpenAPI-спецификации', () => {
    const document = loadProjectOpenApiDocument()
    const paths = document.paths as Record<string, unknown>
    const pathItem = paths['/api/meeting-types'] as Record<string, unknown>
    const get = pathItem.get as {
      responses?: Record<string, unknown>
      parameters?: unknown[]
    }
    const response = get.responses?.['200'] as {
      content?: Record<string, { schema?: Record<string, unknown> }>
    }

    expect(Object.keys(get.responses ?? {})).toEqual(['200'])
    expect(get.parameters).toEqual([])
    expect(response.content?.['application/json']?.schema).toMatchObject({
      type: 'array',
      items: { $ref: '#/components/schemas/MeetingType' },
    })
  })
})
