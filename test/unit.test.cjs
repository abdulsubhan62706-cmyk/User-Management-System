const test = require('node:test');
const assert = require('node:assert/strict');
const { readConfig } = require('../config/env');
const { email, password, id } = require('../utils/input');
const { filterFrom } = require('../services/users');
const { newSetup, unseal, check } = require('../services/totp');
const { generate } = require('otplib');

test('validates ports, MongoDB URIs and production requirements', () => {
    assert.equal(readConfig({}).port, 5000);
    assert.throws(() => readConfig({ PORT: '-1' }), /PORT/);
    assert.throws(() => readConfig({ MONGO_URI: 'https://example.test' }), /MONGO_URI/);
    assert.throws(() => readConfig({ NODE_ENV: 'production' }), /Production requires/);
    assert.throws(() => readConfig({ DEMO_MODE: 'true', MONGO_URI: 'mongodb://localhost/main' }), /separate database/);
});

test('validates scalar input and searches for literal text', () => {
    assert.equal(email(' JORDAN@example.test '), 'jordan@example.test');
    assert.throws(() => email({ $ne: null }), /Email/);
    assert.throws(() => password('é'.repeat(37)), /72 bytes/);
    assert.throws(() => id('unknown'), /Invalid/);
    const filter = filterFrom({ search: '.*', role: 'user', status: 'active' });
    assert.equal(filter.$or[0].name.test('literal .* example'), true);
    assert.equal(filter.$or[0].name.test('other'), false);
    assert.equal(filter.$and.length, 2);
    assert.throws(() => filterFrom({ from: '2026-02-31' }), /date/);
});

test('encrypts, scopes and verifies authenticator secrets', async () => {
    const config = { secret: 'a synthetic test secret for encryption' };
    const setup = newSetup('test-account', config);
    assert.notEqual(setup.secret, setup.encrypted);
    assert.equal(unseal(setup.encrypted, 'test-account', config), setup.secret);
    assert.throws(() => unseal(setup.encrypted, 'different-account', config));
    assert.equal(typeof await check(setup.secret, await generate({ secret: setup.secret })), 'number');
    await assert.rejects(check(setup.secret, 'invalid'), /authentication code/);
});

test('HTTP remains available and reports degraded readiness when MongoDB is absent', async t => {
    const { once } = require('node:events');
    const { createApp } = require('../server');
    const server = createApp(readConfig({})).listen(0, '127.0.0.1');
    await once(server, 'listening');
    t.after(() => new Promise(resolve => server.close(resolve)));
    const url = 'http://127.0.0.1:' + server.address().port;
    for (const path of ['/api/health', '/api/v1/users']) {
        const response = await fetch(url + path);
        assert.equal(response.status, 503);
        await response.json();
    }
    const docs = await fetch(url + '/api/openapi.json');
    assert.equal(docs.status, 200);
    await docs.json();
});
