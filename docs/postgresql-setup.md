# PostgreSQL Development Environment Setup (Eventra)

> **Note:** This document provides setup **instructions** for local development. No PostgreSQL installation, server status, or connection credentials have been verified in this workspace as part of creating this guide.
>
> **Baseline Version:** PostgreSQL 19 is the selected version for this project.

---

## 1. PostgreSQL Installation on Windows

1. Download the PostgreSQL 19 installer for Windows from the official PostgreSQL / EDB downloads page.
2. Run the installer and include:
   - **PostgreSQL Server**
   - **Command Line Tools** (`psql`, `pg_isready`, etc.)
3. Set a strong password for the default `postgres` superuser account and store it in your password manager.
4. Keep the default port `5432` unless you have a port conflict.
5. Add the PostgreSQL `bin` directory (e.g., `C:\Program Files\PostgreSQL\19\bin`) to your Windows `PATH` environment variable so `psql` is available from PowerShell.

---

## 2. PostgreSQL Server Verification

Verify that the PostgreSQL Windows service is running:

```powershell
Get-Service -Name "*postgres*"
```

Expected status when running: `Running`. If stopped, start it from Services (`services.msc`) or an elevated PowerShell prompt:

```powershell
Start-Service -Name "postgresql-x64-19"
```

---

## 3. `psql` CLI Verification

Verify that `psql` is installed and accessible on your `PATH`:

```powershell
psql --version
```

---

## 4. Local Host and Port Configuration

Default local development settings:

| Setting | Value |
| :--- | :--- |
| Host | `localhost` (or `127.0.0.1`) |
| Port | `5432` |
| Database | `eventra_db` |
| Application Role | `eventra_user` |

---

## 5. Creation of `eventra_db` and `eventra_user`

Connect as the `postgres` administrator role:

```powershell
psql -U postgres -h localhost -p 5432
```

Inside `psql`, create the dedicated application role and database (replace `<STRONG_PASSWORD>` with a locally generated password):

```sql
CREATE ROLE eventra_user WITH LOGIN PASSWORD '<STRONG_PASSWORD>';
CREATE DATABASE eventra_db OWNER eventra_user;
```

Grant schema privileges if needed for migrations:

```sql
\c eventra_db
GRANT ALL ON SCHEMA public TO eventra_user;
```

Exit `psql` with `\q`.

---

## 6. Database Connection Verification

Test connecting as the application role:

```powershell
psql -U eventra_user -d eventra_db -h localhost -p 5432
```

---

## 7. Basic SQL Verification Queries

Once connected to `eventra_db` as `eventra_user`, run:

```sql
SELECT current_database(), current_user, version();
SELECT NOW();
```

---

## 8. Secure Password Handling

- **Never** commit real database passwords or `.env` files to Git (`.gitignore` already excludes `.env` and `.env.*`).
- Store local credentials only in `.env` (copied from `.env.example`) or a local secret manager.
- Use distinct, randomly generated passwords for `postgres` (admin) and `eventra_user` (application).
- In production, inject `DATABASE_URL` via environment secrets rather than files.

---

## 9. Administrator Role vs. Application Role

| Aspect | Administrator Role (`postgres`) | Application Role (`eventra_user`) |
| :--- | :--- | :--- |
| **Purpose** | Server administration, creating databases/roles, backups. | Used by the Eventra backend and migrations for `eventra_db`. |
| **Privileges** | Full superuser across all databases. | Scoped to `eventra_db` (least-privilege principle). |
| **Usage** | Manual admin tasks only; **never** used in application `.env`. | Configured in `DATABASE_URL` for the application. |

---

## 10. Troubleshooting Connection Errors

- **`psql: command not found`**: Add `C:\Program Files\PostgreSQL\19\bin` to your Windows `PATH` and restart PowerShell.
- **`connection to server at "localhost" (::1), port 5432 failed: Connection refused`**:
  - Check that the PostgreSQL service is `Running` (`Get-Service -Name "*postgres*"`).
  - Confirm PostgreSQL is listening on port `5432` (`netstat -ano | findstr 5432`).
- **`FATAL: password authentication failed for user "eventra_user"`**:
  - Verify the password, or reset it as `postgres`: `ALTER ROLE eventra_user WITH PASSWORD '<NEW_PASSWORD>';`.
  - Check `pg_hba.conf` authentication method (e.g., `scram-sha-256` or `md5`).
- **`FATAL: database "eventra_db" does not exist`**:
  - Connect as `postgres` and verify with `\l`, then create `eventra_db` if missing.
