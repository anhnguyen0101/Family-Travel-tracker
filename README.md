# Family Travel Tracker — Setup & Run

This project is a small Node.js/Express app that tracks which countries family members have visited. It uses PostgreSQL for data storage and EJS for server-side templates.

This README explains how to create the database, load the provided CSV data, and run the web server locally on macOS (commands will also work on Linux; Windows users can use WSL or pgAdmin).

## Prerequisites

- Node.js (v16+ recommended)
- npm (comes with Node)
- PostgreSQL (12+ recommended)

On macOS you can install PostgreSQL with Homebrew:

```bash
brew install postgresql
# start postgres (if not already running)
brew services start postgresql
```

Or use the official installers: https://www.postgresql.org/download/

## Project files of interest

- `index.js` — Express server (DB connection is configured here)
- `queries.sql` — SQL used by the exercises and also creates `users` and `visited_countries` example data
- `countries.csv` — list of country codes and names (used to populate the `countries` table)
- `capitals.csv`, `flags.csv`, `world-food.csv` — extra CSVs included in the repo (optional)

## Database setup (quick)

By default the server's DB client in `index.js` is configured as:

```js
user: "postgres",
host: "localhost",
database: "world",
password: "123456",
port: 5432,
```

You have two options:

1) Create a local Postgres database and user to match that configuration (quickest). OR
2) Create your own DB/user and update the connection config in `index.js` to match.

### Option A — Make Postgres match the project (example)

Open a terminal and run (you may need to run these commands with the correct admin user for your Postgres install):

```bash
# create the database
createdb world

# open psql as the default superuser to set the password for `postgres` user
psql -U postgres
-- inside psql prompt:
ALTER USER postgres WITH PASSWORD '123456';
\q
```

Note: on some macOS installs the `postgres` role may not exist or `psql` authentication may be different. If you prefer, create a new role and database and then update `index.js` with the new credentials instead (see Option B).

### Option B — Create a dedicated role + DB and update the config

```bash
# create a role and DB (replace <your_pass> with a secure password)
psql -U postgres
CREATE USER travel_user WITH PASSWORD '<your_pass>';
CREATE DATABASE world OWNER travel_user;
GRANT ALL PRIVILEGES ON DATABASE world TO travel_user;
\q

# then edit index.js and set user: 'travel_user', password: '<your_pass>'
```

## Create tables and load data

1) Create the `countries` table and populate it from the provided CSV:

```bash
# from the project root
psql -U postgres -d world -c "CREATE TABLE countries (id INTEGER PRIMARY KEY, country_code CHAR(2), country_name TEXT);"

# import the CSV (\copy runs on the client and can access local files)
psql -U postgres -d world -c "\copy countries(id,country_code,country_name) FROM 'countries.csv' WITH CSV HEADER;"
```

If you created a different DB user (Option B), replace `-U postgres` with `-U travel_user` (and you'll be prompted for the password you set).

2) Run the project's `queries.sql` to create the `users` and `visited_countries` example tables/data. (This file also contains other example SQL from the exercise — it's safe to run.)

```bash
psql -U postgres -d world -f queries.sql
```

This will create the `users` and `visited_countries` tables and insert example users (Angela and Jack) and some sample visited rows.

3) Verify the data was loaded:

```bash
psql -U postgres -d world -c "SELECT count(*) FROM countries;"
psql -U postgres -d world -c "SELECT * FROM users;"
psql -U postgres -d world -c "SELECT * FROM visited_countries LIMIT 10;"
```

## Install Node dependencies

From the project directory:

```bash
npm install
```

This installs `express`, `ejs`, `pg`, and `body-parser` (dependencies already in `package.json`).

## Run the web server

Start the server with Node:

```bash
node index.js
```

The server listens on port 3000. Open http://localhost:3000 in a browser.

If you get EADDRINUSE, another process is using port 3000. You can:

```bash
# find process using port 3000
lsof -i :3000
# then kill <PID>
kill <PID>
```

## Notes & troubleshooting

- If the app cannot connect to Postgres, double-check `index.js` DB creds and that the `world` database exists.
- If you change DB credentials, restart the server after editing `index.js`.
- The app currently uses simple server-side state for the selected user (`currentUserId` in `index.js`). In a multi-user production setting you'd want per-session state (e.g., via `express-session`).
- The AJAX endpoints (`/api/add` and `/api/delete`) expect `application/x-www-form-urlencoded` POST bodies. If you change to JSON, update both client code and server body parsing.

## Quick verification steps

1. Start Postgres and ensure `world` DB is present and `countries` is populated.
2. Run `node index.js` in the project root.
3. Visit http://localhost:3000, pick or create a user, and try adding/removing visited countries using the Add box and the Visited list.

If anything fails, copy any server errors from the terminal and browser console logs and paste them here — I can help debug the exact failure.

Enjoy — and tell me if you want me to add a short npm-script for starting, or to make DB connection configurable with environment variables.
