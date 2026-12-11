module.exports = {
  apps: [
    {
      name: 'khan-md-worker-1',
      script: 'index.js',
      instances: 1,
      autorestart: true,
      watch: false,
      max_memory_restart: '1500M',
      env: {
        NODE_ENV: 'production',
        WORKER_ID: 'worker-1',
        PORT: 3000,
        MAX_USER_SESSIONS: 150
      }
    }
  ]
};
