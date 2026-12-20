export type EventStatus = 'DRAFT' | 'PUBLISHED' | 'CANCELLED';

export interface EventRecord {
  id: string;
  organizerId: string;
  title: string;
  description: string;
  venue: string;
  startsAt: Date;
  endsAt: Date;
  totalCapacity: number;
  availableTickets: number;
  status: EventStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface PaginatedEvents {
  items: EventRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
