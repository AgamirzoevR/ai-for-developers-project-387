import "@typespec/http";
import "@typespec/openapi3";

using Http;

@service(#{ title: "Запись на звонок" })
@server("http://127.0.0.1:3100", "Local development")
namespace BookingService;

model MeetingType {
  id: string;
  title: string;
  description: string;
  durationMinutes: int32;
}

model CreateMeetingTypeRequest {
  id: string;
  title: string;
  description?: string;
  durationMinutes: int32;
}

model FieldError {
  field: string;
  message: string;
}

model ErrorResponse {
  code: string;
  message: string;
  fieldErrors?: FieldError[];
}

model Slot {
  start: string;
  end: string;
}

model WorkingHours {
  weekdays: string[];
  startTime: string;
  endTime: string;
}

model BookingWindow {
  startDate: string;
  endDate: string;
}

model DaySlots {
  date: string;
  slots: Slot[];
}

/**
 * Параметры бронирования: часовой пояс Europe/Moscow (UTC+3),
 * рабочие часы Пн–Пт 09:00–18:00, окно записи — 14 календарных дней
 * начиная с сегодняшнего дня по часовому поясу владельца.
 * Слот и шаг стартов равны длительности выбранного типа встречи.
 */
model SlotsResponse {
  timeZone: string;
  workingHours: WorkingHours;
  bookingWindow: BookingWindow;
  days: DaySlots[];
}

model MeetingTypeSummary {
  id: string;
  title: string;
}

model GuestDetails {
  name: string;
  email: string;
  comment: string;
}

model GuestDetailsInput {
  name: string;
  email: string;
  comment?: string;
}

model CreateReservationRequest {
  meetingTypeId: string;
  start: string;
  guest: GuestDetailsInput;
}

model Reservation {
  id: string;
  meetingType: MeetingTypeSummary;
  start: string;
  end: string;
  guest: GuestDetails;
}

@route("/api/meeting-types")
@get
op listMeetingTypes(): {
  @statusCode statusCode: 200;
  @body body: MeetingType[];
};

@route("/api/meeting-types")
@post
op createMeetingType(
  @body body: CreateMeetingTypeRequest,
): {
    @statusCode statusCode: 201;
    @body body: MeetingType;
  } | {
    @statusCode statusCode: 400;
    @body body: ErrorResponse;
  } | {
    @statusCode statusCode: 409;
    @body body: ErrorResponse;
  };

@route("/api/meeting-types/{id}")
@get
op getMeetingType(
  @path id: string,
): {
  @statusCode statusCode: 200;
  @body body: MeetingType;
} | {
  @statusCode statusCode: 404;
  @body body: ErrorResponse;
};

@route("/api/meeting-types/{id}/slots")
@get
op getMeetingTypeSlots(
  @path id: string,
): {
  @statusCode statusCode: 200;
  @body body: SlotsResponse;
} | {
  @statusCode statusCode: 404;
  @body body: ErrorResponse;
};

@route("/api/reservations")
@get
op listReservations(): {
  @statusCode statusCode: 200;
  @body body: Reservation[];
};

@route("/api/reservations")
@post
op createReservation(
  @body body: CreateReservationRequest,
): {
  @statusCode statusCode: 201;
  @body body: Reservation;
} | {
  @statusCode statusCode: 400;
  @body body: ErrorResponse;
} | {
  @statusCode statusCode: 404;
  @body body: ErrorResponse;
} | {
  @statusCode statusCode: 409;
  @body body: ErrorResponse;
};

@route("/api/reservations/{id}")
@delete
op deleteReservation(
  @path id: string,
): {
  @statusCode statusCode: 204;
} | {
  @statusCode statusCode: 404;
  @body body: ErrorResponse;
} | {
  @statusCode statusCode: 409;
  @body body: ErrorResponse;
};
