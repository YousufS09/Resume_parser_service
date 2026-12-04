const app = require('./app');
const { connectDB } = require('./config/db');
const { runMigrations } = require('./config/migrate');
const { assertAuthConfigured } = require('./services/authService');

const PORT = process.env.PORT || 3000;

const start = async () => {
  assertAuthConfigured();
  await connectDB();

  try {
    await runMigrations();
  } catch (error) {
    console.error('Database migration failed:', error.message);
    process.exit(1);
  }

  app.listen(PORT, () => {
    console.log(`Server is running on port ${PORT}`);
  });
};

start();
