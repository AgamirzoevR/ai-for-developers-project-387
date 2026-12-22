import { describe, expect, it } from 'vitest'
import {
  assertOpenApiResponse,
  createOpenApiValidator,
  loadProjectOpenApiDocument,
  projectOpenApiPath,
  type OpenApiDocument,
} from './helpers/openapi.js'

const fixtureSpec: OpenApiDocument = {
  openapi: '3.0.0',
  info: { title: 'Fixture API', version: '1.0.0' },
  paths: {
    '/api/items': {
      get: {
        responses: {
          '200': {
            description: 'Items',
            content: {
              'application/json': {
                schema: {
                  type: 'array',
                  items: { $ref: '#/components/schemas/Item' },
                },
              },
            },
          },
        },
      },
      post: {
        responses: {
          '201': {
            description: 'Created item',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Item' },
              },
            },
          },
          '400': { $ref: '#/components/responses/ValidationError' },
        },
      },
    },
    '/api/items/{id}': {
      get: {
        responses: {
          '200': {
            description: 'Item',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Item' },
              },
            },
          },
          '404': {
            description: 'Item not found',
            content: {
              'application/json': {
                schema: { $ref: '#/components/schemas/Error' },
              },
            },
          },
        },
      },
    },
  },
  components: {
    responses: {
      ValidationError: {
        description: 'Validation error',
        content: {
          'application/json': {
            schema: { $ref: '#/components/schemas/Error' },
          },
        },
      },
    },
    schemas: {
      Item: {
        type: 'object',
        required: ['id', 'name'],
        properties: {
          id: { type: 'string' },
          name: { type: 'string' },
          description: { type: 'string', nullable: true },
          rank: { type: 'integer', minimum: 1, exclusiveMinimum: true },
        },
      },
      Error: {
        type: 'object',
        required: ['code', 'message'],
        properties: {
          code: { type: 'string' },
          message: { type: 'string' },
          fieldErrors: {
            type: 'array',
            items: {
              type: 'object',
              required: ['field', 'message'],
              properties: {
                field: { type: 'string' },
                message: { type: 'string' },
              },
            },
          },
        },
      },
    },
  },
}

describe('OpenAPI response validation helper', () => {
  const validator = createOpenApiValidator(fixtureSpec)

  it('accepts valid 200, 201 and error responses', () => {
    expect(
      validator.validateResponse({
        method: 'GET',
        path: '/api/items',
        status: 200,
        body: [{ id: 'first', name: 'First', description: null }],
      }),
    ).toEqual([])

    expect(
      validator.validateResponse({
        method: 'POST',
        path: '/api/items',
        status: 201,
        body: { id: 'second', name: 'Second', rank: 2 },
      }),
    ).toEqual([])

    expect(
      validator.validateResponse({
        method: 'POST',
        path: '/api/items',
        status: 400,
        body: {
          code: 'VALIDATION_ERROR',
          message: 'Проверьте заполнение полей',
          fieldErrors: [{ field: 'name', message: 'Укажите название' }],
        },
      }),
    ).toEqual([])

    expect(
      validator.validateResponse({
        method: 'GET',
        path: '/api/items/second',
        status: 404,
        body: { code: 'ITEM_NOT_FOUND', message: 'Элемент не найден' },
      }),
    ).toEqual([])
  })

  it('rejects a status that is not defined for the operation', () => {
    const errors = validator.validateResponse({
      method: 'GET',
      path: '/api/items',
      status: 418,
      body: [],
    })

    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('418')
  })

  it('rejects a body that does not match the response schema', () => {
    const missingName = validator.validateResponse({
      method: 'POST',
      path: '/api/items',
      status: 201,
      body: { id: 'second' },
    })
    expect(missingName.join('\n')).toMatch(/name/)

    const wrongListShape = validator.validateResponse({
      method: 'GET',
      path: '/api/items',
      status: 200,
      body: { id: 'first', name: 'First' },
    })
    expect(wrongListShape.join('\n')).toMatch(/array/)

    const missingErrorCode = validator.validateResponse({
      method: 'POST',
      path: '/api/items',
      status: 400,
      body: { message: 'Проверьте заполнение полей' },
    })
    expect(missingErrorCode.join('\n')).toMatch(/code/)

    const exclusiveMinimum = validator.validateResponse({
      method: 'POST',
      path: '/api/items',
      status: 201,
      body: { id: 'third', name: 'Third', rank: 1 },
    })
    expect(exclusiveMinimum.join('\n')).toMatch(/rank|exclusiveMinimum/)
  })

  it('matches concrete paths against templated paths and reports unknown operations', () => {
    expect(
      validator.validateResponse({
        method: 'GET',
        path: '/api/items/any-id?with=query',
        status: 200,
        body: { id: 'any-id', name: 'Any', description: 'Text' },
      }),
    ).toEqual([])

    const errors = validator.validateResponse({
      method: 'GET',
      path: '/api/unknown',
      status: 200,
      body: {},
    })

    expect(errors).toHaveLength(1)
    expect(errors[0]).toContain('GET')
    expect(errors[0]).toContain('/api/unknown')
  })

  it('asserts responses and throws a readable error on mismatch', () => {
    expect(() =>
      assertOpenApiResponse(
        validator,
        { status: 200, body: [{ id: 'first', name: 'First' }] },
        { method: 'GET', path: '/api/items' },
      ),
    ).not.toThrow()

    expect(() =>
      assertOpenApiResponse(
        validator,
        { status: 418, body: [] },
        { method: 'GET', path: '/api/items' },
      ),
    ).toThrow(/418/)
  })

  it('loads the generated OpenAPI contract for project validation', () => {
    const spec = loadProjectOpenApiDocument()

    expect(projectOpenApiPath.replaceAll('\\', '/')).toMatch(
      /contract\/openapi\/openapi\.yaml$/,
    )
    expect(spec.openapi).toMatch(/^3\./)
    expect(spec.paths).toBeTypeOf('object')
    expect(() => createOpenApiValidator(spec)).not.toThrow()
  })
})
