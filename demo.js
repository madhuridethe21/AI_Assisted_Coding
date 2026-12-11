const path = require('node:path');
const fs = require('node:fs');
const Database = require('better-sqlite3');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const express = require('express');

const PASSWORD_ROUNDS = 12;
const TOKEN_LIFETIME = '1h';

function createDatabase(filename = path.join(process.cwd(), 'data', 'users.sqlite')) {
  if (filename !== ':memory:') {
    fs.mkdirSync(path.dirname(path.resolve(filename)), { recursive: true });
  }

  const db = new Database(filename);
  db.pragma('foreign_keys = ON');
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
      updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )
  `);
  return db;
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    createdAt: user.created_at,
    updatedAt: user.updated_at,
  };
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validateEmail(value) {
  if (typeof value !== 'string') return null;
  const email = value.trim().toLowerCase();
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ? email
    : null;
}

function validateName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 100 ? name : null;
}

function validatePassword(value) {
  return typeof value === 'string' && value.length >= 8 && value.length <= 128;
}

function isUniqueConstraint(error) {
  return error && error.code === 'SQLITE_CONSTRAINT_UNIQUE';
}

function createApp({ db, jwtSecret } = {}) {
  if (!db) throw new Error('A SQLite database instance is required.');
  if (typeof jwtSecret !== 'string' || jwtSecret.length < 32) {
    throw new Error('JWT_SECRET must be set to at least 32 characters.');
  }

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  function authenticate(req, res, next) {
    const authorization = req.get('authorization');
    const match = authorization && authorization.match(/^Bearer ([^\s]+)$/i);
    if (!match) {
      return res.status(401).json({ error: 'A valid bearer token is required.' });
    }

    let payload;
    try {
      payload = jwt.verify(match[1], jwtSecret, { algorithms: ['HS256'] });
    } catch (error) {
      if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
        return res.status(401).json({ error: 'Invalid or expired token.' });
      }
      return next(error);
    }

    const userId = payload && typeof payload === 'object' ? Number(payload.sub) : NaN;
    if (!Number.isSafeInteger(userId) || userId < 1) {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }

    const user = db.prepare(
      'SELECT id, name, email, password_hash, created_at, updated_at FROM users WHERE id = ?'
    ).get(userId);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired token.' });
    }

    req.user = user;
    return next();
  }

  function issueToken(user) {
    return jwt.sign({}, jwtSecret, {
      algorithm: 'HS256',
      subject: String(user.id),
      expiresIn: TOKEN_LIFETIME,
    });
  }

  app.get('/health', (req, res) => res.json({ status: 'ok' }));

  app.post('/api/auth/register', async (req, res) => {
    if (!isObject(req.body)) {
      return res.status(400).json({ error: 'A JSON object is required.' });
    }
    const allowedKeys = ['name', 'email', 'password'];
    if (Object.keys(req.body).some((key) => !allowedKeys.includes(key))) {
      return res.status(400).json({ error: 'Request contains unsupported fields.' });
    }

    const name = validateName(req.body.name);
    const email = validateEmail(req.body.email);
    if (!name || !email || !validatePassword(req.body.password)) {
      return res.status(400).json({
        error: 'Name, a valid email, and a password of 8 to 128 characters are required.',
      });
    }

    const passwordHash = await bcrypt.hash(req.body.password, PASSWORD_ROUNDS);
    try {
      const result = db.prepare(
        'INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)'
      ).run(name, email, passwordHash);
      const user = db.prepare(
        'SELECT id, name, email, created_at, updated_at FROM users WHERE id = ?'
      ).get(Number(result.lastInsertRowid));
      return res.status(201).json({ user: publicUser(user), token: issueToken(user) });
    } catch (error) {
      if (isUniqueConstraint(error)) {
        return res.status(409).json({ error: 'An account with that email already exists.' });
      }
      throw error;
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    if (!isObject(req.body) || typeof req.body.email !== 'string' ||
        typeof req.body.password !== 'string') {
      return res.status(400).json({ error: 'Email and password are required.' });
    }

    const email = validateEmail(req.body.email);
    const user = email
      ? db.prepare('SELECT * FROM users WHERE email = ?').get(email)
      : null;
    if (!user || !(await bcrypt.compare(req.body.password, user.password_hash))) {
      return res.status(401).json({ error: 'Invalid email or password.' });
    }

    return res.json({ user: publicUser(user), token: issueToken(user) });
  });

  app.get('/api/users/me', authenticate, (req, res) => {
    res.json({ user: publicUser(req.user) });
  });

  app.patch('/api/users/me', authenticate, async (req, res) => {
    if (!isObject(req.body)) {
      return res.status(400).json({ error: 'A JSON object is required.' });
    }

    const allowedKeys = ['name', 'email', 'password'];
    const fields = Object.keys(req.body);
    if (fields.length === 0 || fields.some((key) => !allowedKeys.includes(key))) {
      return res.status(400).json({ error: 'Provide one or more supported fields to update.' });
    }

    const updates = [];
    const values = [];
    if (Object.prototype.hasOwnProperty.call(req.body, 'name')) {
      const name = validateName(req.body.name);
      if (!name) return res.status(400).json({ error: 'Name must be 1 to 100 characters.' });
      updates.push('name = ?');
      values.push(name);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'email')) {
      const email = validateEmail(req.body.email);
      if (!email) return res.status(400).json({ error: 'A valid email is required.' });
      updates.push('email = ?');
      values.push(email);
    }
    if (Object.prototype.hasOwnProperty.call(req.body, 'password')) {
      if (!validatePassword(req.body.password)) {
        return res.status(400).json({ error: 'Password must be 8 to 128 characters.' });
      }
      updates.push('password_hash = ?');
      values.push(await bcrypt.hash(req.body.password, PASSWORD_ROUNDS));
    }

    updates.push("updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')");
    values.push(req.user.id);
    try {
      db.prepare(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`).run(...values);
    } catch (error) {
      if (isUniqueConstraint(error)) {
        return res.status(409).json({ error: 'An account with that email already exists.' });
      }
      throw error;
    }

    const user = db.prepare(
      'SELECT id, name, email, created_at, updated_at FROM users WHERE id = ?'
    ).get(req.user.id);
    return res.json({ user: publicUser(user) });
  });

  app.delete('/api/users/me', authenticate, (req, res) => {
    db.prepare('DELETE FROM users WHERE id = ?').run(req.user.id);
    return res.status(204).end();
  });

  app.use((req, res) => res.status(404).json({ error: 'Route not found.' }));

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Request body must contain valid JSON.' });
    }
    if (error.status === 413) {
      return res.status(413).json({ error: 'Request body is too large.' });
    }
    console.error('Unhandled API error:', error);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

function startServer() {
  require('dotenv').config();
  const jwtSecret = process.env.JWT_SECRET;
  if (!jwtSecret || jwtSecret.length < 32) {
    throw new Error('Set JWT_SECRET to a random value of at least 32 characters.');
  }

  const port = Number(process.env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535.');
  }

  const db = createDatabase(process.env.DB_PATH || path.join(process.cwd(), 'data', 'users.sqlite'));
  const app = createApp({ db, jwtSecret });
  const server = app.listen(port, () => {
    console.log(`REST API listening on port ${port}`);
  });
  return { app, db, server };
}

if (require.main === module) {
  try {
    startServer();
  } catch (error) {
    console.error('Unable to start the REST API:', error.message);
    process.exitCode = 1;
  }
}

module.exports = { createApp, createDatabase, startServer };
