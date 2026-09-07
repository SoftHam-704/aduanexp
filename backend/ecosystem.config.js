// PM2 — AduanExp backend (rodar com: pm2 start ecosystem.config.js)
// PORT vem do .env (ou do PORT injetado pelo SaveInCloud/Jelastic — dotenv NÃO sobrescreve env existente).
module.exports = {
  apps: [
    {
      name: 'aduanexp-backend',
      script: 'dist/server.js',
      cwd: __dirname,
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      max_memory_restart: '512M',
      env: { NODE_ENV: 'production' },
      error_file: './logs/pm2-error.log',
      out_file: './logs/pm2-out.log',
      time: true,
    },
  ],
};
