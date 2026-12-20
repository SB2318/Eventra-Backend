import { Request, Response } from 'express';
import { EventCache } from './events.cache.js';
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

export function createEventsControllers(cache?: EventCache) {
  return {
    listPublishedEventsController: async (req: Request, res: Response): Promise<void> => {
      const result = await listPublishedEvents(req.query as unknown as ListEventsQuery, cache);
      res.status(200).json(result);
    },
    getEventByIdController: async (req: Request, res: Response): Promise<void> => {
      const event = await getEventById(req.params.id as string, req.user, cache);
      res.status(200).json({ event });
    },
    updateEventController: async (req: Request, res: Response): Promise<void> => {
      const event = await updateEvent(req.params.id as string, req.user!.id, req.body, cache);
      res.status(200).json({ event });
    },
    cancelEventController: async (req: Request, res: Response): Promise<void> => {
      const result = await cancelEvent(req.params.id as string, req.user!.id, cache);
      res.status(200).json(result);
    },
  };
}
