import { AppError } from '../../errors/AppError.js';
import { metrics } from '../../observability/metrics.js';
import {
  cancelBookingWithLock,
  createBookingWithLock,
  findBookingById,
  findCustomerBookings,
  IdempotentBookingResult,
} from './bookings.repository.js';
import { ListBookingsQuery } from './bookings.schemas.js';
import { BookingRecord, PaginatedBookings } from './bookings.types.js';

export async function createBooking(
  customerId: string,
  eventId: string,
  quantity: number,
  idempotencyKey?: string
): Promise<IdempotentBookingResult> {
  try {
    const result = await createBookingWithLock(customerId, eventId, quantity, idempotencyKey);
    metrics.recordBookingSuccess();
    return result;
  } catch (err) {
    metrics.recordBookingFailure();
    throw err;
  }
}

export function listCustomerBookings(
  customerId: string,
  query: ListBookingsQuery
): Promise<PaginatedBookings> {
  return findCustomerBookings(customerId, query);
}

export async function getCustomerBookingById(
  bookingId: string,
  customerId: string
): Promise<BookingRecord> {
  const booking = await findBookingById(bookingId);
  if (!booking) {
    throw new AppError(404, 'NOT_FOUND', 'Booking not found');
  }
  if (booking.customerId !== customerId) {
    throw new AppError(403, 'FORBIDDEN', 'You do not own this booking');
  }
  return booking;
}

export function cancelCustomerBooking(
  bookingId: string,
  customerId: string
): Promise<BookingRecord> {
  return cancelBookingWithLock(bookingId, customerId);
}
