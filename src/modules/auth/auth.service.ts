import bcrypt from 'bcrypt';
import jwt, { SignOptions } from 'jsonwebtoken';
import { pool } from '../../config/database.js';
import { Env } from '../../config/env.js';
import { AppError } from '../../errors/AppError.js';
import { LoginInput, RegisterInput } from './auth.schemas.js';

export type UserRole = 'ORGANIZER' | 'CUSTOMER';

export interface PublicUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

const BCRYPT_ROUNDS = 12;

async function registerUser(input: RegisterInput, role: UserRole): Promise<PublicUser> {
  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  const result = await pool.query<{
    id: string;
    name: string;
    email: string;
    role: UserRole;
    created_at: Date;
  }>(
    `INSERT INTO users (name, email, password_hash, role)
     VALUES ($1, $2, $3, $4)
     RETURNING id, name, email, role, created_at`,
    [input.name, input.email, passwordHash, role]
  );

  const row = result.rows[0];
  if (!row) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Failed to create user');
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    createdAt: row.created_at,
  };
}

export function registerCustomer(input: RegisterInput): Promise<PublicUser> {
  return registerUser(input, 'CUSTOMER');
}

export function registerOrganizer(input: RegisterInput): Promise<PublicUser> {
  return registerUser(input, 'ORGANIZER');
}

export async function loginUser(
  input: LoginInput,
  env: Env
): Promise<{ accessToken: string; user: Omit<PublicUser, 'createdAt'> }> {
  const result = await pool.query<{
    id: string;
    name: string;
    email: string;
    password_hash: string;
    role: UserRole;
  }>(
    `SELECT id, name, email, password_hash, role
     FROM users
     WHERE LOWER(email) = LOWER($1)`,
    [input.email]
  );

  const user = result.rows[0];
  if (!user) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  const passwordValid = await bcrypt.compare(input.password, user.password_hash);
  if (!passwordValid) {
    throw new AppError(401, 'UNAUTHORIZED', 'Invalid email or password');
  }

  const accessToken = jwt.sign(
    { sub: user.id, role: user.role },
    env.JWT_SECRET,
    {
      algorithm: 'HS256',
      expiresIn: env.JWT_EXPIRES_IN as SignOptions['expiresIn'],
    }
  );

  return {
    accessToken,
    user: {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    },
  };
}

export async function getCurrentUser(userId: string): Promise<PublicUser> {
  const result = await pool.query<{
    id: string;
    name: string;
    email: string;
    role: UserRole;
    created_at: Date;
  }>(
    `SELECT id, name, email, role, created_at
     FROM users
     WHERE id = $1`,
    [userId]
  );

  const user = result.rows[0];
  if (!user) {
    throw new AppError(404, 'NOT_FOUND', 'User not found');
  }

  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.created_at,
  };
}
