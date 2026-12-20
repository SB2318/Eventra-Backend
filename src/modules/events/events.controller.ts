import { Request, Response } from 'express';
import { ListEventsQuery } from './events.schemas.js';
import {
  cancelEvent,
  createEvent,
  getEventById,
  listOrganizerEvents,
  listPublishedEvents,
  updateEvent,
} from './events.service.js';

export async function createEventController(req: Request, res: Response): Promise<void> {
  const event = await createEvent(req.user!.id, req.body);
  res.status(201).json({ event });
}

export async function listOrganizerEventsController(req: Request, res: Response): Promise<void> {
  const result = await listOrganizerEvents(req.user!.id, req.query as unknown as ListEventsQuery);
  res.status(200).json(result);
}

export async function listPublishedEventsController(req: Request, res: Response): Promise<void> {
  const result = await listPublishedEvents(req.query as unknown as ListEventsQuery);
  res.status(200).json(result);
}

export async function getEventByIdController(req: Request, res: Response): Promise<void> {
  const event = await getEventById(req.params.id as string, req.user);
  res.status(200).json({ event });
}

export async function updateEventController(req: Request, res: Response): Promise<void> {
  const event = await updateEvent(req.params.id as string, req.user!.id, req.body);
  res.status(200).json({ event });
}

export async function cancelEventController(req: Request, res: Response): Promise<void> {
  const result = await cancelEvent(req.params.id as string, req.user!.id);
  res.status(200).json(result);
}
