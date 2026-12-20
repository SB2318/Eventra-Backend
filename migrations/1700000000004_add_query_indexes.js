exports.up = (pgm) => {
  //  Published event browsing ordered by start time
  pgm.createIndex('events', ['status', 'starts_at'], {
    name: 'events_status_starts_at_idx',
  });

  //  Customer booking history (replace single-column index to avoid redundancy)
  pgm.dropIndex('bookings', 'customer_id', {
    name: 'bookings_customer_id_index',
  });
  pgm.createIndex('bookings', ['customer_id', { name: 'created_at', sort: 'DESC' }], {
    name: 'bookings_customer_id_created_at_idx',
  });

  //  Event-specific booking & notification recipient lookup (replace single-column index)
  pgm.dropIndex('bookings', 'event_id', {
    name: 'bookings_event_id_index',
  });
  pgm.createIndex('bookings', ['event_id', 'status'], {
    name: 'bookings_event_id_status_idx',
  });
};

exports.down = (pgm) => {
  pgm.dropIndex('bookings', ['event_id', 'status'], {
    name: 'bookings_event_id_status_idx',
  });
  pgm.createIndex('bookings', 'event_id', {
    name: 'bookings_event_id_index',
  });

  pgm.dropIndex('bookings', ['customer_id', { name: 'created_at', sort: 'DESC' }], {
    name: 'bookings_customer_id_created_at_idx',
  });
  pgm.createIndex('bookings', 'customer_id', {
    name: 'bookings_customer_id_index',
  });

  pgm.dropIndex('events', ['status', 'starts_at'], {
    name: 'events_status_starts_at_idx',
  });
};
