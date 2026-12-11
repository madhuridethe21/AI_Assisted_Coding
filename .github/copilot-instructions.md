# Copilot instructions

## Project commands

- Install dependencies: `npm install`
- Start the API: `npm start` (loads `.env`; requires `JWT_SECRET` with at least 32 characters)
- Run the API test suite: `npm test`
- Run the API test file directly: `node --test demo.test.js`
- Run one test by name: `node --test --test-name-pattern="registers, authenticates" demo.test.js`

There are no build or lint scripts in `package.json`.

## Architecture

- `demo.js` is the API entry point and application module. It initializes the SQLite `users` table, exports `createDatabase` and `createApp` for reuse, and starts the listener through `startServer` when run directly.
- The database defaults to `data/users.sqlite`; `DB_PATH` overrides it. The schema is created at startup with `CREATE TABLE IF NOT EXISTS`.
- Express middleware, auth routes, user routes, and JSON error handling are all defined in `demo.js`. Registration and login are public; `/api/users/me` read, update, and delete routes require a JWT.
- Registration hashes passwords with bcrypt. The auth middleware verifies HS256 tokens and loads the account from SQLite. Responses pass user records through `publicUser`, which omits password hashes and maps database timestamps to camelCase JSON fields.
- `demo.test.js` tests the API through Supertest using an injected in-memory SQLite database, so tests do not depend on or modify the local `data/users.sqlite` file.
- `README.md` documents setup, environment variables, and endpoint behavior.

## Codebase conventions

- Use CommonJS modules (`require`/`module.exports`) and Node's built-in `node:` imports.
- Keep database access on `better-sqlite3` prepared statements; bind user-provided values rather than interpolating them into SQL. Database columns use snake_case; API user objects use camelCase via `publicUser`.
- Keep API construction injectable with `createApp({ db, jwtSecret })`. Use `createDatabase(':memory:')` in route tests and close the database after each test.
- Validate request bodies and explicitly whitelist accepted fields before updating a user. API failures use JSON objects with an `error` field and appropriate HTTP status codes.
- Configuration is read from `.env` by `startServer`; never add real secrets to `.env.example` or source files. JWT secrets must be at least 32 characters.
