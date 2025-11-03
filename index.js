import express from "express";
import bodyParser from "body-parser";
import pg from "pg";

const app = express();
const port = 3000;

const db = new pg.Client({
  user: "postgres",
  host: "localhost",
  database: "world",
  password: "123456",
  port: 5432,
});
db.connect();

app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static("public"));

let currentUserId = 1;

let users = [
  { id: 1, name: "Angela", color: "teal" },
  { id: 2, name: "Jack", color: "powderblue" },
];

// Load users from the database. If DB fails, return the existing in-memory users.
async function loadUsersFromDb() {
  try {
    const r = await db.query('SELECT id, name, color FROM users ORDER BY id');
    return r.rows.map((row) => ({ id: row.id, name: row.name, color: row.color }));
  } catch (err) {
    console.error('Error loading users from DB, falling back to in-memory users', err.message || err);
    return users;
  }
}

// Return the list of visited countries (code + name) for a specific user.
// If no userId is provided, return an empty list.
async function checkVisisted(userId) {
  if (!userId) return [];
  // Join visited_countries to countries to get the friendly name
  const result = await db.query(
    `SELECT v.country_code, c.country_name
     FROM visited_countries v
     LEFT JOIN countries c ON v.country_code = c.country_code
     WHERE v.user_id = $1
     ORDER BY c.country_name`,
    [userId]
  );
  // return array of objects: { country_code, country_name }
  return result.rows.map((r) => ({ country_code: r.country_code, country_name: r.country_name }));
}
app.get("/", async (req, res) => {
  // Refresh the users list from the DB so the UI reflects the actual users table.
  users = await loadUsersFromDb();

  // Only fetch visited countries for the currently-selected user
  const countries = await checkVisisted(currentUserId);
  // Determine color from the currently selected user so the UI reflects selection
  const currentUser = users.find((u) => u.id === currentUserId);
  const color = currentUser ? currentUser.color : "teal";
  // Read optional one-time flash message from query params (set by redirects)
  const flash = req.query.flash;
  const flashType = req.query.flashType;

  res.render("index.ejs", {
    countries: countries,
    total: countries.length,
    users: users,
    color: color,
    currentUserId: currentUserId,
    flash: flash,
    flashType: flashType,
  });
});
app.post("/add", async (req, res) => {
  const input = req.body["country"];

  try {
    const result = await db.query(
      "SELECT country_code, country_name FROM countries WHERE LOWER(country_name) LIKE '%' || $1 || '%';",
      [input.toLowerCase()]
    );

    const data = result.rows[0];
    if (!data) {
      // No match found — redirect back with a friendly message.
      const msg = encodeURIComponent(`No country matching "${input}" found`);
      return res.redirect(`/?flash=${msg}&flashType=error`);
    }
    const countryCode = data.country_code;
    const countryName = data.country_name || countryCode;

    try {
      // Insert the visited country for the currently selected user.
      await db.query(
        "INSERT INTO visited_countries (country_code, user_id) VALUES ($1, $2)",
        [countryCode, currentUserId]
      );
        const msg = encodeURIComponent(`Added ${countryName} for user`);
        return res.redirect(`/?flash=${msg}&flashType=success`);
    } catch (err) {
      console.log("Error inserting visited_countries:", err);
        console.log('Insert error:', err && err.message ? err.message : err);
        // Detect Postgres unique-constraint errors (duplicate entry) and show a friendly message.
        // Postgres unique-violation error code is '23505'.
        if (err && err.code === '23505') {
          const msg = encodeURIComponent(`${countryName} is already in this user's visited list`);
          return res.redirect(`/?flash=${msg}&flashType=info`);
        }

        // Other errors: show a generic friendly error
        const msg = encodeURIComponent(err && err.message ? err.message : 'Error saving visited country');
        return res.redirect(`/?flash=${msg}&flashType=error`);
    }
  } catch (err) {
    console.log(err);
    const msg = encodeURIComponent('Error looking up country');
    return res.redirect(`/?flash=${msg}&flashType=error`);
  }
});
app.post("/user", async (req, res) => {
  // Handle selecting an existing user from the form.
  // The form submits the selected user's id in `req.body.user`.
  try {
    if (req.body.user) {
      const uid = parseInt(req.body.user, 10);
      if (!Number.isNaN(uid)) {
        currentUserId = uid;
        // Optionally update any server-side rendering state here.
      }
    }
    // Redirect back to the main page after handling selection.
    return res.redirect("/");
  } catch (err) {
    console.error("Error handling /user POST:", err);
    return res.status(500).send("Server error");
  }
});

// Render the new-user form so users can enter name and color
app.get("/new", async (req, res) => {
  try {
    // Pass any flash data forwarded in the query string (e.g. after redirect)
    const flash = req.query.flash;
    const flashType = req.query.flashType;
    res.render("new.ejs", { flash: flash, flashType: flashType });
  } catch (err) {
    console.error("Error rendering new user form:", err);
    res.status(500).send("Server error");
  }
});

app.post("/new", async (req, res) => {
  // Read name and color from the form body and insert into the users table.
  // Also push the created user into the in-memory `users` array so the
  // current page render (which uses the `users` variable) reflects the
  // new member immediately.
  const name = req.body.name;
  const color = req.body.color;

  if (!name || !color) {
    // Redirect back to the new form with an error-like flash
    const msg = encodeURIComponent('Name and color are required');
    return res.redirect(`/new?flash=${msg}&flashType=error`);
  }

  try {
    const insertResult = await db.query(
      "INSERT INTO users (name, color) VALUES ($1, $2) RETURNING id",
      [name, color]
    );

    // If the DB returned the new id, add to the in-memory users array
    const newId = insertResult.rows[0] && insertResult.rows[0].id;
    if (newId) {
      // Refresh users from DB so the list is authoritative
      users = await loadUsersFromDb();
      // Select the newly-created user so subsequent adds go to them
      currentUserId = newId;
    }

    const msg = encodeURIComponent(`Created new user "${name}"`);
    return res.redirect(`/?flash=${msg}&flashType=success`);
  } catch (err) {
    console.error("Error adding new family member:", err);
    const msg = encodeURIComponent(err && err.message ? err.message : 'Error adding new family member');
    return res.redirect(`/new?flash=${msg}&flashType=error`);
  }
});

// JSON API for adding a visited country (used by AJAX). Returns JSON with status
app.post('/api/add', async (req, res) => {
  const input = req.body && (req.body.country || req.body.countryName || req.body.q);
  if (!input) return res.status(400).json({ ok: false, error: 'country required' });
  try {
    const result = await db.query(
      "SELECT country_code, country_name FROM countries WHERE LOWER(country_name) LIKE '%' || $1 || '%';",
      [input.toLowerCase()]
    );
    const data = result.rows[0];
    if (!data) return res.status(404).json({ ok: false, error: 'no match' });
    const countryCode = data.country_code;
    const countryName = data.country_name || countryCode;

    try {
      await db.query(
        'INSERT INTO visited_countries (country_code, user_id) VALUES ($1, $2)',
        [countryCode, currentUserId]
      );
      return res.json({ ok: true, action: 'added', country: { country_code: countryCode, country_name: countryName } });
    } catch (err) {
      if (err && err.code === '23505') {
        return res.json({ ok: false, action: 'duplicate', country: { country_code: countryCode, country_name: countryName } });
      }
      console.error('api/add error', err && err.message ? err.message : err);
      return res.status(500).json({ ok: false, error: 'insert failed' });
    }
  } catch (err) {
    console.error('api/add lookup error', err && err.message ? err.message : err);
    return res.status(500).json({ ok: false, error: 'lookup failed' });
  }
});

// JSON API for removing a visited country for the current user (used by AJAX)
app.post('/api/delete', async (req, res) => {
  const code = req.body && (req.body.country_code || req.body.code || req.body.country);
  if (!code) return res.status(400).json({ ok: false, error: 'country_code required' });
  try {
    // Delete and return the deleted country_code; use WITH ... RETURNING so we can join to get the friendly name
    const q = `WITH deleted AS (
      DELETE FROM visited_countries WHERE country_code = $1 AND user_id = $2 RETURNING country_code
    ) SELECT d.country_code, c.country_name FROM deleted d LEFT JOIN countries c ON d.country_code = c.country_code;`;
    const result = await db.query(q, [code, currentUserId]);
    if (!result.rows || result.rows.length === 0) {
      return res.json({ ok: false, action: 'not_found' });
    }
    const row = result.rows[0];
    return res.json({ ok: true, action: 'deleted', country: { country_code: row.country_code, country_name: row.country_name } });
  } catch (err) {
    console.error('/api/delete error', err && err.message ? err.message : err);
    return res.status(500).json({ ok: false, error: 'delete failed' });
  }
});

// Dedicated visited page
app.get('/visited', async (req, res) => {
  try {
    users = await loadUsersFromDb();
    const countries = await checkVisisted(currentUserId);
    const currentUser = users.find((u) => u.id === currentUserId);
    const color = currentUser ? currentUser.color : 'teal';
    res.render('visited.ejs', { users, countries, currentUserId, color });
  } catch (err) {
    console.error('Error rendering visited page', err);
    res.status(500).send('Server error');
  }
});

app.listen(port, () => {
  console.log(`Server running on http://localhost:${port}`);
});
