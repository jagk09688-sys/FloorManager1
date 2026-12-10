// PM2 process config — runs backend + frontend on Windows startup
// Usage:
//   pm2 start ecosystem.config.js
//   pm2 save
//   pm2 startup   (follow the printed command to register auto-start)

module.exports = {
  apps: [
    {
      name: "fm-backend",
      cwd: "./Backened",
      script: "server.js",
      interpreter: "node",
      env: {
        NODE_ENV: "production",
        APP_PORT: "5001",
      },
      // Restart on crash, wait 3 s before restart
      autorestart: true,
      watch: false,
      max_memory_restart: "300M",
    },
    {
      name: "fm-frontend",
      cwd: "./frontend",
      // Run Next's JS entry with node: node_modules/.bin/next is a shell
      // script that Windows cannot start directly.
      script: "node_modules/next/dist/bin/next",
      args: "start -p 3000",
      interpreter: "node",
      // API calls go to /api on this server and are forwarded to the backend
      // (BACKEND_URL, default http://localhost:5001, is fixed at `next build`).
      // Backend settings (DATABASE_URL, JWT_SECRET, SMTP_*) live in Backened/.env.
      env: {
        NODE_ENV: "production",
      },
      autorestart: true,
      watch: false,
      max_memory_restart: "500M",
    },
  ],
};
