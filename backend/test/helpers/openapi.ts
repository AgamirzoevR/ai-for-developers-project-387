import { readFileSync } from 'node:fs'
import path from 'node:path'
import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv'
import { parse } from 'yaml'

export interface OpenApiDocument {
  openapi: string
  info?: Record<string, unknown>
  paths?: Record<string, unknown>
  components?: Record<string, unknown>
  [key: string]: unknown
}

export interface OpenApiOperation {
  method: string
  path: string
}

export interface OpenApiResponseInput extends OpenApiOperation {
  status: number
  body: unknown
}

export interface OpenApiValidator {
  validateResponse(input: OpenApiResponseInput): string[]
}

const SCHEMA_MAP_KEYS = new Set([
  'properties',
  'patternProperties',
  'definitions',
  '$defs',
  'dependentSchemas',
])
const SCHEMA_ARRAY_KEYS = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems'])
const SCHEMA_SINGLE_KEYS = new Set([
  'items',
  'additionalProperties',
  'additionalItems',
  'not',
  'if',
  'then',
  'else',
  'contains',
  'propertyNames',
])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function normalizeSchemaReference(reference: string): string {
  const prefix = '#/components/schemas/'
  if (!reference.startsWith(prefix)) {
    return reference
  }
  return `#/definitions/${reference.slice(prefix.length)}`
}

function normalizeSchema(schema: unknown): unknown {
  if (Array.isArray(schema)) {
    return schema.map(normalizeSchema)
  }
  if (!isRecord(schema)) {
    return schema
  }

  const normalized: Record<string, unknown> = {}
  let nullable = false

  for (const [key, value] of Object.entries(schema)) {
    if (key === 'nullable') {
      nullable = value === true
      continue
    }
    if (key === '$ref' && typeof value === 'string') {
      normalized[key] = normalizeSchemaReference(value)
      continue
    }
    if (
      (key === 'exclusiveMinimum' || key === 'exclusiveMaximum') &&
      typeof value === 'boolean'
    ) {
      continue
    }
    if (SCHEMA_MAP_KEYS.has(key) && isRecord(value)) {
      normalized[key] = Object.fromEntries(
        Object.entries(value).map(([name, child]) => [name, normalizeSchema(child)]),
      )
      continue
    }
    if (SCHEMA_ARRAY_KEYS.has(key) && Array.isArray(value)) {
      normalized[key] = value.map(normalizeSchema)
      continue
    }
    if (SCHEMA_SINGLE_KEYS.has(key)) {
      normalized[key] = normalizeSchema(value)
      continue
    }
    normalized[key] = value
  }

  // Translate OpenAPI 3.0 boolean exclusive bounds to JSON Schema draft-07.
  if (schema.exclusiveMinimum === true && typeof schema.minimum === 'number') {
    delete normalized.minimum
    normalized.exclusiveMinimum = schema.minimum
  }
  if (schema.exclusiveMaximum === true && typeof schema.maximum === 'number') {
    delete normalized.maximum
    normalized.exclusiveMaximum = schema.maximum
  }

  // OpenAPI 3.0 nullable has no direct JSON Schema draft-07 equivalent.
  if (nullable) {
    return { anyOf: [normalized, { type: 'null' }] }
  }
  return normalized
}

function resolveJsonPointer(document: OpenApiDocument, pointer: string): unknown {
  if (!pointer.startsWith('#/')) {
    throw new Error(`Unsupported OpenAPI reference: ${pointer}`)
  }

  let current: unknown = document
  for (const rawSegment of pointer.slice(2).split('/')) {
    const segment = decodeURIComponent(rawSegment)
      .replaceAll('~1', '/')
      .replaceAll('~0', '~')
    if (!isRecord(current) || !Object.hasOwn(current, segment)) {
      throw new Error(`Unresolvable OpenAPI reference: ${pointer}`)
    }
    current = current[segment]
  }
  return current
}

function dereferenceObject(
  document: OpenApiDocument,
  value: unknown,
): Record<string, unknown> {
  let current = value
  const seen = new Set<string>()

  while (isRecord(current) && typeof current.$ref === 'string') {
    const reference = current.$ref
    if (seen.has(reference)) {
      throw new Error(`Circular OpenAPI reference: ${reference}`)
    }
    seen.add(reference)
    current = resolveJsonPointer(document, reference)
  }

  if (!isRecord(current)) {
    throw new Error('Expected an OpenAPI object')
  }
  return current
}

function componentSchemaDefinitions(document: OpenApiDocument): Record<string, unknown> {
  const components = document.components
  if (!isRecord(components) || !isRecord(components.schemas)) {
    return {}
  }
  return Object.fromEntries(
    Object.entries(components.schemas).map(([name, schema]) => [name, normalizeSchema(schema)]),
  )
}

function normalizeRequestPath(requestPath: string): string {
  if (/^https?:\/\//i.test(requestPath)) {
    return new URL(requestPath).pathname
  }
  return new URL(requestPath, 'http://openapi.invalid').pathname
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function findPathItem(
  paths: Record<string, unknown>,
  requestPath: string,
): { template: string; item: Record<string, unknown> } | undefined {
  const exact = paths[requestPath]
  if (isRecord(exact)) {
    return { template: requestPath, item: exact }
  }

  for (const [template, candidate] of Object.entries(paths)) {
    if (!template.includes('{') || !isRecord(candidate)) {
      continue
    }
    const pattern = template
      .split(/(\{[^{}]+\})/g)
      .map((part) => (/^\{[^{}]+\}$/.test(part) ? '[^/]+' : escapeRegExp(part)))
      .join('')
    if (new RegExp(`^${pattern}$`).test(requestPath)) {
      return { template, item: candidate }
    }
  }
  return undefined
}

function formatAjvError(error: ErrorObject): string {
  const location = error.instancePath === '' ? '(body)' : error.instancePath
  const params = Object.keys(error.params).length > 0 ? ` ${JSON.stringify(error.params)}` : ''
  return `${location} ${error.message ?? error.keyword}${params}`
}

function formatAjvErrors(errors: ErrorObject[] | null | undefined): string[] {
  return (errors ?? []).map(formatAjvError)
}

/**
 * Creates a validator for HTTP statuses and JSON response bodies against an
 * OpenAPI 3.0 document. Returns an empty array when the response matches, or
 * human-readable validation errors otherwise.
 */
export function createOpenApiValidator(document: OpenApiDocument): OpenApiValidator {
  const ajv = new Ajv({
    strict: false,
    allErrors: true,
    validateFormats: false,
  })
  const definitions = componentSchemaDefinitions(document)
  const compiledSchemas = new Map<string, ValidateFunction>()

  function compileSchema(schema: unknown): ValidateFunction {
    const normalized = normalizeSchema(schema)
    const cacheKey = JSON.stringify(normalized)
    const cached = compiledSchemas.get(cacheKey)
    if (cached) {
      return cached
    }

    let responseKey = '__response__'
    while (Object.hasOwn(definitions, responseKey)) {
      responseKey = `_${responseKey}`
    }

    const validate = ajv.compile({
      $schema: 'http://json-schema.org/draft-07/schema#',
      definitions: {
        ...definitions,
        [responseKey]: normalized,
      },
      $ref: `#/definitions/${responseKey}`,
    })
    compiledSchemas.set(cacheKey, validate)
    return validate
  }

  return {
    validateResponse(input) {
      const method = input.method.toUpperCase()
      const requestPath = normalizeRequestPath(input.path)
      const paths = isRecord(document.paths) ? document.paths : {}
      const pathMatch = findPathItem(paths, requestPath)
      if (!pathMatch) {
        return [`No OpenAPI path matches ${method} ${input.path}`]
      }

      const operation = pathMatch.item[input.method.toLowerCase()]
      if (!isRecord(operation)) {
        return [`No OpenAPI operation for ${method} ${pathMatch.template}`]
      }

      const responses = isRecord(operation.responses) ? operation.responses : {}
      const statusKey = String(input.status)
      const responseEntry = Object.hasOwn(responses, statusKey)
        ? responses[statusKey]
        : responses.default

      if (responseEntry === undefined) {
        return [
          `Operation ${method} ${pathMatch.template} does not define response status ${input.status}`,
        ]
      }

      let response: Record<string, unknown>
      try {
        response = dereferenceObject(document, responseEntry)
      } catch (error) {
        return [`Invalid OpenAPI response for ${method} ${pathMatch.template}: ${errorMessage(error)}`]
      }

      const content = response.content
      if (!isRecord(content) || Object.keys(content).length === 0) {
        if (input.body === undefined) {
          return []
        }
        return [
          `Response ${input.status} for ${method} ${pathMatch.template} does not define a body`,
        ]
      }

      const mediaTypeKey =
        Object.keys(content).find(
          (key) =>
            key === 'application/json' ||
            key.startsWith('application/json;') ||
            key === '*/*',
        ) ?? Object.keys(content).find((key) => key.endsWith('+json'))

      if (mediaTypeKey === undefined) {
        return [
          `Response ${input.status} for ${method} ${pathMatch.template} does not define JSON content (found: ${Object.keys(content).join(', ')})`,
        ]
      }

      const mediaType = content[mediaTypeKey]
      if (!isRecord(mediaType)) {
        return [`Invalid OpenAPI media type for ${method} ${pathMatch.template}`]
      }
      if (mediaType.schema === undefined) {
        return []
      }
      if (input.body === undefined) {
        return [`Response ${input.status} for ${method} ${pathMatch.template} expects a JSON body`]
      }

      let validate: ValidateFunction
      try {
        validate = compileSchema(mediaType.schema)
      } catch (error) {
        return [
          `Failed to compile OpenAPI schema for ${method} ${pathMatch.template}: ${errorMessage(error)}`,
        ]
      }

      if (validate(input.body)) {
        return []
      }

      return formatAjvErrors(validate.errors).map(
        (error) => `${method} ${pathMatch.template} ${input.status}: ${error}`,
      )
    },
  }
}

/**
 * Asserts that a response matches an OpenAPI operation and throws a readable
 * error listing every status/body mismatch.
 */
export function assertOpenApiResponse(
  validator: OpenApiValidator,
  response: { status: number; body: unknown },
  operation: OpenApiOperation,
): void {
  const errors = validator.validateResponse({
    method: operation.method,
    path: operation.path,
    status: response.status,
    body: response.body,
  })
  if (errors.length > 0) {
    throw new Error(
      `Response does not match OpenAPI for ${operation.method.toUpperCase()} ${operation.path} (status ${response.status}):\n${errors.map((error) => `  - ${error}`).join('\n')}`,
    )
  }
}

export const projectOpenApiPath = path.resolve(
  import.meta.dirname,
  '../../../contract/openapi/openapi.yaml',
)

export function loadOpenApiDocument(filePath: string): OpenApiDocument {
  const contents = readFileSync(filePath, 'utf8')
  const parsed: unknown = parse(contents)

  if (!isRecord(parsed) || typeof parsed.openapi !== 'string') {
    throw new Error(`Invalid OpenAPI document: ${filePath}`)
  }

  return parsed as OpenApiDocument
}

export function loadProjectOpenApiDocument(): OpenApiDocument {
  return loadOpenApiDocument(projectOpenApiPath)
}

let projectValidator: OpenApiValidator | undefined

export function getProjectOpenApiValidator(): OpenApiValidator {
  projectValidator ??= createOpenApiValidator(loadProjectOpenApiDocument())
  return projectValidator
}

/**
 * Validates an HTTP API test response against the generated contract in
 * contract/openapi/openapi.yaml, for both success (200/201) and error statuses:
 *
 * expectOpenApiResponse(response, { method: 'POST', path: '/api/meeting-types' })
 */
export function expectOpenApiResponse(
  response: { status: number; body: unknown },
  operation: OpenApiOperation,
): void {
  assertOpenApiResponse(getProjectOpenApiValidator(), response, operation)
}
