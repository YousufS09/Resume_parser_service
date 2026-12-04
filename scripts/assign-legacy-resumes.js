// Gives resumes uploaded before login existed (no owner) to one user account.
// Usage: npm run assign-legacy -- user@example.com
require('dotenv').config({ quiet: true });

const { pool } = require('../src/config/db');
const { runMigrations } = require('../src/config/migrate');

const main = async () => {
  const email = (process.argv[2] || '').trim().toLowerCase();

  if (!email) {
    console.error('Usage: npm run assign-legacy -- user@example.com');
    process.exitCode = 1;
    return;
  }

  await runMigrations();

  const userResult = await pool.query('SELECT user_id FROM app_user WHERE email = $1', [email]);
  const user = userResult.rows[0];

  if (!user) {
    console.error(`No account with email ${email}. Register in the app first.`);
    process.exitCode = 1;
    return;
  }

  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // A legacy candidate whose email the user already has would break the (user_id, email) unique index.
    // Those are skipped and reported; everything else is assigned.
    const clashes = await client.query(
      `
        SELECT legacy.candidate_id, legacy.email
        FROM candidate legacy
        WHERE legacy.user_id IS NULL
          AND legacy.email IS NOT NULL
          AND EXISTS (SELECT 1 FROM candidate own WHERE own.user_id = $1 AND own.email = legacy.email)
      `,
      [user.user_id]
    );
    const skippedIds = clashes.rows.map((row) => row.candidate_id);

    const candidates = await client.query(
      'UPDATE candidate SET user_id = $1 WHERE user_id IS NULL AND NOT (candidate_id = ANY($2::bigint[]))',
      [user.user_id, skippedIds]
    );
    const resumes = await client.query(
      `
        UPDATE resume SET user_id = $1
        WHERE user_id IS NULL
          AND (candidate_id IS NULL OR NOT (candidate_id = ANY($2::bigint[])))
      `,
      [user.user_id, skippedIds]
    );

    await client.query('COMMIT');
    console.log(`Assigned ${resumes.rowCount} resumes and ${candidates.rowCount} candidates to ${email}.`);

    if (clashes.rows.length > 0) {
      console.warn(
        `Skipped ${clashes.rows.length} candidates (and their resumes) whose email you already have: ` +
          `${clashes.rows.map((row) => row.email).join(', ')}. They stay unassigned; delete or re-upload them if needed.`
      );
    }
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

main()
  .catch((error) => {
    console.error('Failed:', error.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
