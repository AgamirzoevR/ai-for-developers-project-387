export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function extractFieldErrors<Field extends string>(
  error: unknown,
  fieldMap: ReadonlyMap<string, Field>,
): Partial<Record<Field, string>> | null {
  if (!isRecord(error) || !Array.isArray(error.fieldErrors)) {
    return null
  }

  const fieldErrors: Partial<Record<Field, string>> = {}
  let hasFieldError = false

  for (const item of error.fieldErrors) {
    if (
      !isRecord(item) ||
      typeof item.field !== 'string' ||
      typeof item.message !== 'string'
    ) {
      continue
    }
    const field = fieldMap.get(item.field)
    if (field === undefined) {
      continue
    }
    fieldErrors[field] = item.message
    hasFieldError = true
  }

  return hasFieldError ? fieldErrors : null
}

export function readErrorMessage(error: unknown): string | null {
  if (
    !isRecord(error) ||
    typeof error.message !== 'string' ||
    error.message.length === 0
  ) {
    return null
  }
  return error.message
}
