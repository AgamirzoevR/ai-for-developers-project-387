export interface FieldError {
  field: string
  message: string
}

export interface ErrorResponse {
  code: string
  message: string
  fieldErrors?: FieldError[]
}

export function invalidRequestError(): ErrorResponse {
  return {
    code: 'VALIDATION_ERROR',
    message: 'Некорректный запрос',
  }
}

export function fieldValidationError(fieldErrors: FieldError[]): ErrorResponse {
  return {
    code: 'VALIDATION_ERROR',
    message: 'Проверьте заполнение полей',
    fieldErrors,
  }
}

export function meetingTypeNotFoundError(): ErrorResponse {
  return {
    code: 'MEETING_TYPE_NOT_FOUND',
    message: 'Тип встречи не найден',
  }
}

export function meetingTypeIdTakenError(): ErrorResponse {
  return {
    code: 'MEETING_TYPE_ID_TAKEN',
    message: 'Проверьте заполнение полей',
    fieldErrors: [{ field: 'id', message: 'Тип встречи с таким id уже существует' }],
  }
}

export function slotNotAvailableError(): ErrorResponse {
  return {
    code: 'SLOT_NOT_AVAILABLE',
    message: 'Это время недоступно для записи. Выберите другое время.',
  }
}

export function reservationConflictError(): ErrorResponse {
  return {
    code: 'RESERVATION_CONFLICT',
    message: 'Это время уже занято. Выберите другое время.',
  }
}

export function reservationNotFoundError(): ErrorResponse {
  return {
    code: 'RESERVATION_NOT_FOUND',
    message: 'Запись не найдена',
  }
}

export function reservationNotUpcomingError(): ErrorResponse {
  return {
    code: 'RESERVATION_NOT_UPCOMING',
    message: 'Отменить можно только предстоящую встречу',
  }
}
