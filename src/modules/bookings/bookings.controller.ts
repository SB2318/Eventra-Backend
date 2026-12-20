import { Request, Response } from 'express';
import { ListBookingsQuery } from './bookings.schemas.js';
import {
  createBooking,
  getCustomerBookingById,
  listCustomerBookings,
} from './bookings.service.js';

export async function createBookingController(req: Request, res: Response): Promise<void> {
  const booking = await createBooking(
    req.user!.id,
    req.params.id as string,
    req.body.quantity
  );
  res.status(201).json({ booking });
}

export async function listCustomerBookingsController(req: Request, res: Response): Promise<void> {
  const result = await listCustomerBookings(
    req.user!.id,
    req.query as unknown as ListBookingsQuery
  );
  res.status(200).json(result);
}

export async function getCustomerBookingByIdController(req: Request, res: Response): Promise<void> {
  const booking = await getCustomerBookingById(req.params.id as string, req.user!.id);
  res.status(200).json({ booking });
}
