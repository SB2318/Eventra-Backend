import { AppError } from '../../errors/AppError.js';
import {
  createBookingWithLock,
  findBookingById,
  findCustomerBookings,
} from './bookings.repository.js';
import { ListBookingsQuery } from './bookings.schemas.js';
import { BookingRecord, PaginatedBookings } from './bookings.types.js';

export function createBooking(
  customerId: string,
  eventId: string,
  quantity: number
): Promise<BookingRecord> {
  return createBookingWithLock(customerId, eventId, quantity);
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
