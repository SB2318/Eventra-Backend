exports.up = (pgm) => {
  pgm.createTable('notification_deliveries', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    delivery_key: {
      type: 'varchar(255)',
      notNull: true,
      unique: true,
    },
    channel: {
      type: 'varchar(20)',
      notNull: true,
      default: 'EMAIL',
    },
    recipient_email: {
      type: 'varchar(255)',
      notNull: true,
    },
    template_name: {
      type: 'varchar(100)',
      notNull: true,
    },
    status: {
      type: 'varchar(20)',
      notNull: true,
      default: 'PENDING',
    },
    provider_message_id: {
      type: 'varchar(255)',
    },
    attempts: {
      type: 'integer',
      notNull: true,
      default: 0,
    },
    last_error: {
      type: 'text',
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

  pgm.addConstraint('notification_deliveries', 'notification_deliveries_status_check', {
    check: "status IN ('PENDING', 'ACCEPTED', 'FAILED')",
  });
};

exports.down = (pgm) => {
  pgm.dropTable('notification_deliveries');
};
