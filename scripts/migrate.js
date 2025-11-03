import pg from "pg";

async function run() {
  const db = new pg.Client({
    user: "postgres",
    host: "localhost",
    database: "world",
    password: "123456",
    port: 5432,
  });

  try {
    await db.connect();
    console.log('Connected to DB');

    // Add user_id column if missing
    try {
      await db.query("ALTER TABLE visited_countries ADD COLUMN IF NOT EXISTS user_id integer;");
      console.log('Ensured visited_countries.user_id exists');
    } catch (err) {
      console.error('Error adding user_id column (this may be fine if already exists):', err.message || err);
    }

    // Optionally populate missing user_id with 1 to avoid nulls for existing rows
    try {
      await db.query("UPDATE visited_countries SET user_id = 1 WHERE user_id IS NULL;");
      console.log('Populated missing user_id values with 1');
    } catch (err) {
      console.error('Error populating user_id:', err.message || err);
    }

    // Try to add a foreign key constraint; PostgreSQL may throw if constraint exists.
    try {
      await db.query("ALTER TABLE visited_countries ADD CONSTRAINT visited_countries_user_fk FOREIGN KEY (user_id) REFERENCES users(id);");
      console.log('Added foreign key constraint to visited_countries(user_id) -> users(id)');
    } catch (err) {
      console.error('Could not add foreign key constraint (may already exist):', err.message || err);
    }

    // Optional: add unique constraint to prevent duplicate user/country pairs
    try {
      await db.query("ALTER TABLE visited_countries ADD CONSTRAINT visited_user_country_unique UNIQUE (user_id, country_code);");
      console.log('Added unique constraint (user_id, country_code)');
    } catch (err) {
      console.error('Could not add unique constraint (may already exist):', err.message || err);
    }

    console.log('Migration complete');
  } catch (err) {
    console.error('Migration failed:', err.message || err);
  } finally {
    await db.end();
  }
}

run();
