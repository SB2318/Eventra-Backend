exports.up = (pgm) => {
  pgm.sql('CREATE EXTENSION IF NOT EXISTS "pgcrypto";');

  pgm.createTable('users', {
    id: {
      type: 'uuid',
      primaryKey: true,
      default: pgm.func('gen_random_uuid()'),
    },
    name: {
      type: 'varchar(255)',
      notNull: true,
    },
    email: {
      type: 'varchar(255)',
      notNull: true,
    },
    password_hash: {
      type: 'text',
      notNull: true,
    },
    role: {
      type: 'varchar(20)',
      notNull: true,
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

  pgm.addConstraint('users', 'users_role_check', {
    check: "role IN ('ORGANIZER', 'CUSTOMER')",
  });

  pgm.sql('CREATE UNIQUE INDEX users_email_lower_idx ON users (LOWER(email));');
};

exports.down = (pgm) => {
  pgm.dropTable('users');
};
