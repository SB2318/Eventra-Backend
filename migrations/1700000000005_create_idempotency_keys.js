exports.up = (pgm) => {
  pgm.createTable('idempotency_keys', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    user_id: {
      type: 'uuid',
      notNull: true,
      references: 'users(id)',
      onDelete: 'CASCADE',
    },
    endpoint: {
      type: 'varchar(255)',
      notNull: true,
    },
    idempotency_key: {
      type: 'varchar(255)',
      notNull: true,
    },
    request_hash: {
      type: 'varchar(64)',
      notNull: true,
    },
    status: {
      type: 'varchar(20)',
      notNull: true,
    },
    response_status: {
      type: 'integer',
    },
    response_body: {
      type: 'jsonb',
    },
    created_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func('NOW()'),
    },
    expires_at: {
      type: 'timestamptz',
      notNull: true,
      default: pgm.func("NOW() + interval '24 hours'"),
    },
  });

  pgm.addConstraint('idempotency_keys', 'idempotency_keys_status_check', {
    check: "status IN ('IN_PROGRESS', 'COMPLETED')",
  });

  pgm.addConstraint('idempotency_keys', 'idempotency_keys_scope_unique', {
    unique: ['user_id', 'endpoint', 'idempotency_key'],
  });
};

exports.down = (pgm) => {
  pgm.dropTable('idempotency_keys');
};
