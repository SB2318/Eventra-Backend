exports.up = (pgm) => {
  pgm.createTable('events', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    organizer_id: {
      type: 'uuid',
      notNull: true,
      references: 'users(id)',
      onDelete: 'RESTRICT',
    },
    title: {
      type: 'varchar(255)',
      notNull: true,
    },
    description: {
      type: 'text',
      notNull: true,
    },
    venue: {
      type: 'varchar(255)',
      notNull: true,
    },
    starts_at: {
      type: 'timestamptz',
      notNull: true,
    },
    ends_at: {
      type: 'timestamptz',
      notNull: true,
    },
    total_capacity: {
      type: 'integer',
      notNull: true,
    },
    available_tickets: {
      type: 'integer',
      notNull: true,
    },
    status: {
      type: 'varchar(20)',
      notNull: true,
      default: 'DRAFT',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
    updated_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
  });

  pgm.addConstraint('events', 'events_status_check', {
    check: "status IN ('DRAFT', 'PUBLISHED', 'CANCELLED')",
  });
  pgm.addConstraint('events', 'events_total_capacity_check', {
    check: 'total_capacity > 0',
  });
  pgm.addConstraint('events', 'events_available_tickets_check', {
    check: 'available_tickets >= 0 AND available_tickets <= total_capacity',
  });
  pgm.addConstraint('events', 'events_time_range_check', {
    check: 'ends_at > starts_at',
  });
  pgm.createIndex('events', 'organizer_id');
};

exports.down = (pgm) => {
  pgm.dropTable('events');
};
