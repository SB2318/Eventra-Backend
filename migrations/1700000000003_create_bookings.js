exports.up = (pgm) => {
  pgm.createTable('bookings', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    event_id: {
      type: 'uuid',
      notNull: true,
      references: 'events(id)',
      onDelete: 'RESTRICT',
    },
    customer_id: {
      type: 'uuid',
      notNull: true,
      references: 'users(id)',
      onDelete: 'RESTRICT',
    },
    quantity: {
      type: 'integer',
      notNull: true,
    },
    status: {
      type: 'varchar(20)',
      notNull: true,
      default: 'CONFIRMED',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
  });

  pgm.addConstraint('bookings', 'bookings_quantity_check', {
    check: 'quantity > 0',
  });
  pgm.addConstraint('bookings', 'bookings_status_check', {
    check: "status IN ('CONFIRMED', 'CANCELLED')",
  });
  pgm.createIndex('bookings', 'event_id');
  pgm.createIndex('bookings', 'customer_id');
};

exports.down = (pgm) => {
  pgm.dropTable('bookings');
};
