# Authentication & Authorization Flow

Eventra uses **bcrypt** for password hashing and **JWT (HS256)** access tokens for stateless API authentication.

## Endpoints (`/api/v1/auth`)

| Method | Path | Access | Description |
| :--- | :--- | :--- | :--- |
| `POST` | `/register` | Public | Registers a new user with role forced to `CUSTOMER`. |
| `POST` | `/register/organizer` | Public | Registers a new user with role forced to `ORGANIZER`. |
| `POST` | `/login` | Public | Verifies credentials and issues a signed JWT access token. |
| `GET` | `/me` | Authenticated | Returns the current user's public profile (never `password_hash`). |
| `GET` | `/organizer-only` | `ORGANIZER` | Organizer-protected route. |
| `GET` | `/customer-only` | `CUSTOMER` | Customer-protected route. |

## Security Controls
- **Role Assignment:** `registerSchema` uses `.strict()`, rejecting any client-supplied `role`. All public registrations default to `CUSTOMER`.
- **Password Storage:** Passwords are hashed with `bcrypt` (`12` salt rounds) and `password_hash` is never returned in API responses.
- **Token Verification:** `authenticate(env)` requires `Authorization: Bearer <token>`, verifies signature and expiration against `env.JWT_SECRET` using `algorithms: ['HS256']`, and attaches `req.user = { id, role }`.
- **RBAC & Ownership:** `requireRole(...roles)` enforces role permissions (`403 FORBIDDEN`), and `requireOwnership(getOwnerId)` verifies `req.user.id === ownerId`.
