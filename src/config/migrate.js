const { pool } = require('./db');

// Idempotent schema changes applied on every start, on top of db/schema.sql.
// Every statement is safe to run again, so deployments need no manual migration step.
const MIGRATIONS = [
  // User accounts
  `CREATE TABLE IF NOT EXISTS app_user (
     user_id bigserial PRIMARY KEY,
     email varchar(255) NOT NULL UNIQUE,
     full_name varchar(255),
     password_hash text NOT NULL,
     created_at timestamp without time zone DEFAULT CURRENT_TIMESTAMP
   )`,

  // Ownership: each user sees only their own resumes and candidates
  'ALTER TABLE resume ADD COLUMN IF NOT EXISTS user_id bigint REFERENCES app_user(user_id) ON DELETE CASCADE',
  'ALTER TABLE candidate ADD COLUMN IF NOT EXISTS user_id bigint REFERENCES app_user(user_id) ON DELETE CASCADE',
  'CREATE INDEX IF NOT EXISTS idx_resume_user ON resume (user_id)',

  // A candidate email is unique per user, not across all users
  'ALTER TABLE candidate DROP CONSTRAINT IF EXISTS candidate_email_key',
  'CREATE UNIQUE INDEX IF NOT EXISTS candidate_user_email_key ON candidate (user_id, email)',

  // Uploaded files are stored in the database so they survive redeploys
  'ALTER TABLE resume ADD COLUMN IF NOT EXISTS file_data bytea',
  'ALTER TABLE resume ADD COLUMN IF NOT EXISTS file_size integer',
];

const runMigrations = async () => {
  const client = await pool.connect();

  try {
    await client.query('BEGIN');
    for (const statement of MIGRATIONS) {
      await client.query(statement);
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

module.exports = { runMigrations };
