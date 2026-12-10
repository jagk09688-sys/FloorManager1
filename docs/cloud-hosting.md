# FloorManager in the cloud (Docker)

Runs the whole app on one Linux server: database, backend (with PDFs), website,
**HTTPS** (Caddy, free certificate, renewed automatically) and a **daily backup**.
Staff open it at `https://your-domain` from anywhere.

## What you need

- A small Linux server: **Ubuntu 24.04, 2 GB RAM, 1 CPU**, in a **Sydney** region
  (DigitalOcean, Vultr, Linode, AWS Lightsail, ...).
- A web address for the app: either a **free DuckDNS name** such as
  `carpetworldhallam.duckdns.org` (step 1), or your own domain, e.g. `app.example.com.au`.
- About an hour the first time.

## 1. Give the server a web address

**Free, with DuckDNS (no domain needed):**

1. Go to <https://www.duckdns.org> and sign in (Google, GitHub, ...).
2. Under **domains**, type a name, e.g. `carpetworldhallam`, and click **add domain**.
3. In the **current ip** box next to it, type the server's IP address and click **update ip**.
4. Your address is now `carpetworldhallam.duckdns.org`: use it as `DOMAIN` in step 4.

Cloud servers keep the same IP, so this is a one-off. Moving to your own domain
later: point it at the server, change `DOMAIN` in `.env`, run `docker compose up -d`.

**Or, with your own domain:** at your domain provider add an **A record**: name `app`
(or whatever you chose) → the server's IP address.

Either way, wait until `ping <your address>` shows the server's IP.

Make sure the server's firewall allows ports **22** (SSH), **80** and **443**.

## 2. Install Docker

Log in to the server (`ssh root@<server-ip>`) and run:

```sh
curl -fsSL https://get.docker.com | sh
```

## 3. Get the app

```sh
git clone https://github.com/jagk09688-sys/FloorManager1.git /opt/floormanager
cd /opt/floormanager
```

The repository is private: when git asks, use the GitHub user name and a
**personal access token** (GitHub → Settings → Developer settings → Tokens) as the password.

## 4. Settings

```sh
cp .env.example .env
nano .env
```

Fill in:

| Setting | What to put |
|---|---|
| `DOMAIN` | `carpetworldhallam.duckdns.org` or `app.example.com.au` (no https://) |
| `POSTGRES_PASSWORD` | a long random password: `openssl rand -base64 24` |
| `JWT_SECRET` | a long random value: `openssl rand -base64 48` |
| `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM`, `SMTP_TO` | Gmail address and its App Password, for emailing quotes/invoices |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | the first login (password 10+ characters) |

Save with Ctrl+O, Enter, Ctrl+X.

## 5. Start it

```sh
docker compose up -d --build
```

The first build takes a few minutes. Then open `https://app.example.com.au` and log in.

**After the first login**, remove the admin password from the settings and restart the backend:

```sh
nano .env                       # clear the ADMIN_PASSWORD= value
docker compose up -d backend
```

## Everyday commands (in /opt/floormanager)

| To | Run |
|---|---|
| See what is running | `docker compose ps` |
| See errors | `docker compose logs --tail 100 backend` (or `frontend`, `caddy`, `backup`) |
| Update to the latest version on GitHub | `git pull && docker compose up -d --build` |
| Restart everything | `docker compose restart` |
| Stop | `docker compose down` (data is kept) |

## Backups

Every day at 2 am (Melbourne time) the `backup` service writes to
`/opt/floormanager/backups`:

- `db-YYYY-MM-DD.dump`: the database
- `uploads-YYYY-MM-DD.tar.gz`: uploaded floor plans, photos and documents

It keeps 30 days (`BACKUP_KEEP_DAYS`). A first backup is made as soon as it starts.

**Copy backups off the server** regularly: if the server is lost, so are backups
kept only on it. Most providers also sell automatic server snapshots; turn them on.
To download from your PC:

```sh
scp root@<server-ip>:/opt/floormanager/backups/db-*.dump .
```

### Restore

```sh
cd /opt/floormanager
docker compose stop backend
# database (replace the date)
docker compose exec -T db pg_restore -U postgres -d flooring_junction --clean --if-exists < backups/db-2026-12-10.dump
# uploaded files
docker compose run --rm --no-deps -v "$PWD/backups:/backups:ro" --entrypoint sh backend -c "cd /app/uploads && tar xzf /backups/uploads-2026-12-10.tar.gz"
docker compose start backend
```

## If something goes wrong

- **Browser says the site is not secure / no certificate**: the domain does not
  point at the server yet, or ports 80/443 are blocked. Check `docker compose logs caddy`.
- **"Set DOMAIN in .env"** when starting: fill in `DOMAIN` in `.env`.
- **Can't log in after many tries**: login locks for 15 minutes after 10 wrong
  passwords from one address. Wait, or `docker compose restart backend`.
