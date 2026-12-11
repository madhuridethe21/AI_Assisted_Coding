const { afterEach, beforeEach, test } = require('node:test');
const assert = require('node:assert/strict');
const request = require('supertest');
const { createApp, createDatabase } = require('./demo');

const jwtSecret = 'a-test-secret-that-is-at-least-32-characters-long';
let db;
let app;

beforeEach(() => {
  db = createDatabase(':memory:');
  app = createApp({ db, jwtSecret });
});

afterEach(() => {
  db.close();
});

test('registers, authenticates, reads, updates, and deletes an account', async () => {
  const registration = await request(app)
    .post('/api/auth/register')
    .send({ name: 'Ada Lovelace', email: 'Ada@example.com', password: 'correct horse battery' });

  assert.equal(registration.status, 201);
  assert.equal(registration.body.user.email, 'ada@example.com');
  assert.equal(Object.hasOwn(registration.body.user, 'password_hash'), false);
  assert.ok(registration.body.token);
  assert.notEqual(
    db.prepare('SELECT password_hash FROM users WHERE id = ?').get(registration.body.user.id).password_hash,
    'correct horse battery'
  );

  const login = await request(app)
    .post('/api/auth/login')
    .send({ email: 'ADA@example.com', password: 'correct horse battery' });
  assert.equal(login.status, 200);

  const profile = await request(app)
    .get('/api/users/me')
    .set('Authorization', `Bearer ${login.body.token}`);
  assert.equal(profile.status, 200);
  assert.equal(profile.body.user.name, 'Ada Lovelace');

  const update = await request(app)
    .patch('/api/users/me')
    .set('Authorization', `Bearer ${login.body.token}`)
    .send({ name: 'Ada Byron' });
  assert.equal(update.status, 200);
  assert.equal(update.body.user.name, 'Ada Byron');

  const deletion = await request(app)
    .delete('/api/users/me')
    .set('Authorization', `Bearer ${login.body.token}`);
  assert.equal(deletion.status, 204);

  const deletedProfile = await request(app)
    .get('/api/users/me')
    .set('Authorization', `Bearer ${login.body.token}`);
  assert.equal(deletedProfile.status, 401);
});

test('rejects duplicate accounts and invalid credentials', async () => {
  const account = { name: 'Test User', email: 'test@example.com', password: 'password123' };
  assert.equal((await request(app).post('/api/auth/register').send(account)).status, 201);
  assert.equal((await request(app).post('/api/auth/register').send(account)).status, 409);
  assert.equal(
    (await request(app).post('/api/auth/login').send({
      email: account.email,
      password: 'wrong-password',
    })).status,
    401
  );
  assert.equal((await request(app).get('/api/users/me')).status, 401);
});

test('rejects malformed registration data and invalid JSON', async () => {
  const invalid = await request(app)
    .post('/api/auth/register')
    .send({ name: '', email: 'not-an-email', password: 'short' });
  assert.equal(invalid.status, 400);

  const malformedJson = await request(app)
    .post('/api/auth/register')
    .set('Content-Type', 'application/json')
    .send('{"name":');
  assert.equal(malformedJson.status, 400);
});
