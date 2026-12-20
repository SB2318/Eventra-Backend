# Deploying Eventra to Amazon Lightsail (Ubuntu + Docker Compose)

## A. Lightsail Instance Creation
- **OS:** Ubuntu 24.04 LTS.
- **Initial Sizing:** `2 vCPU / 2 GB RAM / 60 GB SSD` (minimum recommended for Node.js API + Worker + PostgreSQL 17 + Redis 7 + Caddy on one host; `1 GB RAM` risks OOM under build/load).
- **Static IP:** Attach a Lightsail Static IP so DNS records remain stable across reboots.
- **Firewall:** Allow **only** `22/TCP` (SSH, restricted to your IP), `80/TCP` (HTTP), and `443/TCP` (HTTPS). Never open `5432` or `6379`.

## B. Server Setup
```bash
sudo apt-get update && sudo apt-get upgrade -y
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
sudo mkdir -p /opt/eventra && sudo chown $USER:$USER /opt/eventra
```

## C. Deployment Commands
```bash
cd /opt/eventra
git clone https://github.com/SB2318/Eventra-Backend.git .
cp .env.production.example .env.production
# Edit .env.production with real secrets (never commit .env.production)

# Build production image
docker compose -f docker-compose.yml -f docker-compose.production.yml build

# Start PostgreSQL & Redis first, then run migrations as a one-off task
docker compose -f docker-compose.yml -f docker-compose.production.yml up -d postgres redis
docker compose -f docker-compose.yml -f docker-compose.production.yml run --rm api npx node-pg-migrate up --migrations-dir migrations

# Start all services (API, Worker, Caddy)
docker compose -f docker-compose.yml -f docker-compose.production.yml up -d

# Check health & logs
docker compose ps
docker compose logs -f api worker
```

## D. Networking & HTTPS
- Point your domain `A` record (`api.yourdomain.com`) to the Lightsail Static IP.
- Set `DOMAIN=api.yourdomain.com` in the environment when starting `proxy` (Caddy) so Caddy automatically provisions Let's Encrypt TLS certificates and redirects HTTP -> HTTPS.
- PostgreSQL (`postgres:5432`) and Redis (`redis:6379`) are bound only to the internal `eventra_internal` Docker network.

## E. Security
- Containers run as non-root (`USER node`).
- Redis uses `--requirepass`, `--appendonly yes`, and `--maxmemory-policy noeviction` so BullMQ queue jobs are never silently evicted.
- Configure Docker log rotation (`/etc/docker/daemon.json` with `max-size: "10m"`, `max-file: "5"`).

## F. Operations (Backup, Restore, Rollback)
- **Backup PostgreSQL:**
  ```bash
  docker compose exec -T postgres pg_dump -U eventra_user eventra_db | gzip > backup_$(date +%F).sql.gz
  ```
- **Restore PostgreSQL:**
  ```bash
  gunzip -c backup_YYYY-MM-DD.sql.gz | docker compose exec -T postgres psql -U eventra_user -d eventra_db
  ```
- **Graceful Shutdown:** `docker compose down` sends `SIGTERM`; both `server.ts` and `worker.ts` drain active work before closing PostgreSQL and Redis connections.

## G. Scaling Limitations
Single-instance Lightsail has a single point of failure and shares CPU/RAM/disk I/O across API, Worker, PostgreSQL, and Redis. Migrate to **Amazon RDS** (PostgreSQL), **ElastiCache** (Redis), and **ECS / Fargate** when horizontal API/worker scaling or multi-AZ high availability is required.
