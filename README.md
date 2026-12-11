# Express SQLite User API

An Express REST API that stores accounts in a local SQLite database. Passwords
are hashed with bcrypt, and protected routes require a signed JWT.

## Run

Requires Node.js 20 or newer. Install dependencies with `npm install`, copy
`.env.example` to `.env`, and set `JWT_SECRET` to a unique random value of at
least 32 characters. Then run `npm start`. The default database is created at
`data/users.sqlite`; `DB_PATH` and `PORT` can be overridden in `.env`.

## Endpoints

| Method | Path | Authentication | Description |
| --- | --- | --- | --- |
| `GET` | `/health` | No | Health check |
| `POST` | `/api/auth/register` | No | Create an account and return a JWT |
| `POST` | `/api/auth/login` | No | Authenticate and return a JWT |
| `GET` | `/api/users/me` | Bearer token | Read the authenticated account |
| `PATCH` | `/api/users/me` | Bearer token | Update name, email, and/or password |
| `DELETE` | `/api/users/me` | Bearer token | Delete the authenticated account |

Send JSON with registration fields `name`, `email`, and `password`. Login takes
`email` and `password`. Passwords must contain 8–128 characters; names must
contain 1–100 characters. Include protected-route tokens in the
`Authorization: Bearer <token>` header. Tokens expire after one hour.

Run the API tests with `npm test`.
