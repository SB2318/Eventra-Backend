exports.up = (pgm) => {
  pgm.createTable('outbox_events', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    event_type: {
      type: 'varchar(100)',
      notNull: true,
    },
    payload: {
      type: 'jsonb',
      notNull: true,
    },
    status: {
      type: 'varchar(20)',
      notNull: true,
      default: 'PENDING',
    },
    attempts: {
      type: 'integer',
      notNull: true,
      default: 0,
    },
    last_error: {
      type: 'text',
    },
    next_retry_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
    dispatched_at: {
      type: 'timestamptz',
    },
  });

  pgm.addConstraint('outbox_events', 'outbox_events_status_check', {
    check: "status IN ('PENDING', 'DISPATCHED', 'FAILED')",
  });

  pgm.createIndex('outbox_events', ['status', 'next_retry_at', 'created_at'], {
    name: 'outbox_events_pending_idx',
  });
};

exports.down = (pgm) => {
  pgm.dropTable('outbox_events');
};
