export type BookingStatus = 'CONFIRMED' | 'CANCELLED';

export interface BookingRecord {
  id: string;
  eventId: string;
  customerId: string;
  quantity: number;
  status: BookingStatus;
  createdAt: Date;
}

export interface PaginatedBookings {
  items: BookingRecord[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
