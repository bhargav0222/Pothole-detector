module.exports = {
  apps: [{
    name: 'pothole-api',
    script: 'dist/index.js',
    cwd: '/opt/pothole-api',
    instances: 1,
    autorestart: true,
    max_memory_restart: '600M',
    env: { NODE_ENV: 'production', PORT: 4000 },
  }],
};
