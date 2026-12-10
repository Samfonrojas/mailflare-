export const BOOKING_MINUTE_OPTIONS = Array.from({ length: 13 }, (_, index) => index * 5);
export const BOOKING_DURATION_OPTIONS = BOOKING_MINUTE_OPTIONS.filter((minutes) => minutes > 0);
