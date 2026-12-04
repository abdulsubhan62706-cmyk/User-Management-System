const test = require('node:test');
const assert = require('node:assert/strict');
const { generate } = require('otplib');
const sharp = require('sharp');
const { fixture, testPassword } = require('./fixture.cjs');

test('MongoDB-backed API authentication, authorization and user lifecycle', { timeout: 180000 }, async t => {
    const app = await fixture({ mail: true });
    const delivered = [];
    const realFetch = global.fetch;
    t.mock.method(global, 'fetch', (url, options) => {
        if (url !== 'https://api.brevo.com/v3/smtp/email') return realFetch(url, options);
        delivered.push(JSON.parse(options.body));
        return Promise.resolve(new Response('{}', { status: 201 }));
    });
    const codeFrom = message => new URLSearchParams(new URL(message.textContent.split('\n').at(-1)).hash.slice(1)).values().next().value;
    t.after(() => app.stop());
    const request = (route, { method = 'GET', body, cookie, origin } = {}) => fetch(app.url + '/api' + route, {
        method, headers: {
            ...(cookie && { Cookie: cookie }), ...(origin && { Origin: origin }),
            ...(body && { 'Content-Type': 'application/json' })
        }, body: body && JSON.stringify(body)
    });
    async function login(email) {
        const response = await request('/v1/auth/login', { method: 'POST', body: { email, password: testPassword } });
        assert.equal(response.status, 200);
        const rawCookie = response.headers.get('set-cookie');
        assert.match(rawCookie, /HttpOnly/i);
        assert.match(rawCookie, /SameSite=Lax/i);
        return rawCookie.split(';')[0];
    }
    assert.equal((await request('/health')).status, 200);
    assert.equal((await request('/v1/users')).status, 401);
    assert.equal((await request('/openapi.json')).status, 200);
    assert.equal((await request('/v1/auth/register', {
        method: 'POST', origin: 'https://untrusted.example', body: { name: 'External' }
    })).status, 403);

    const register = await request('/v1/auth/register', {
        method: 'POST', body: { name: 'Test Registrant', email: 'registrant@example.test', password: testPassword, role: 'super_admin' }
    });
    assert.equal(register.status, 201);
    const { user: registrant } = await register.json();
    assert.equal(registrant.role, 'user');
    assert.equal('password' in registrant, false);
    assert.equal(delivered.length, 1);
    assert.equal(delivered[0].to[0].email, registrant.email);
    assert.equal((await request('/v1/auth/verify', {
        method: 'POST', body: { code: codeFrom(delivered[0]) }
    })).status, 204);
    const mine = await login(registrant.email);
    const profile = await request('/v1/me', { method: 'PATCH', cookie: mine, body: { name: 'Updated Registrant' } });
    assert.equal((await profile.json()).user.name, 'Updated Registrant');

    const png = await sharp({ create: { width: 16, height: 16, channels: 4, background: '#4433aa' } }).png().toBuffer();
    assert.equal((await request('/v1/me/avatar', { method: 'PUT', cookie: mine, body: { data: png.toString('base64') } })).status, 204);
    assert.match((await request('/v1/me/avatar', { cookie: mine })).headers.get('content-type'), /image\/webp/);
    assert.equal((await request('/v1/me/avatar', { method: 'PUT', cookie: mine,
        body: { data: Buffer.from('<svg/>').toString('base64') } })).status, 400);

    const person = await login(app.person.email);
    const owner = await login(app.owner.email);
    const admin = await login(app.admin.email);
    assert.equal((await request('/v1/users', { cookie: person })).status, 403);
    assert.equal((await request('/v1/users/' + app.owner._id, { method: 'DELETE', cookie: admin })).status, 403);
    assert.equal((await request('/v1/users/' + app.person._id, {
        method: 'PATCH', cookie: admin, body: { role: 'admin' }
    })).status, 403);
    const list = await request('/v1/users?search=Jordan&limit=1', { cookie: owner });
    assert.deepEqual((await list.json()).users.map(user => user.name), ['Jordan Example']);
    assert.equal((await request('/v1/users?search=.*', { cookie: owner }).then(r => r.json())).total, 0);
    assert.equal((await request('/v1/dashboard', { cookie: owner }).then(r => r.json())).total, 4);
    const report = await request('/v1/dashboard/report?from=2020-02-01&to=2020-02-05', { cookie: owner });
    assert.match(report.headers.get('content-disposition'), /user-analytics.json/);
    assert.equal((await report.json()).registrations.length, 5);
    assert.equal((await request('/v1/users/export', { cookie: owner })).headers.get('content-type').includes('text/csv'), true);

    const route = '/v1/users/' + app.person._id;
    assert.equal((await request(route, { method: 'PATCH', cookie: owner, body: { action: 'suspended' } })).status, 200);
    assert.equal((await request('/v1/me', { cookie: person })).status, 401);
    assert.equal((await request(route, { method: 'DELETE', cookie: owner })).status, 204);
    assert.equal((await request('/v1/users?status=deleted', { cookie: owner }).then(r => r.json())).total, 1);
    assert.equal((await request(route, { method: 'PATCH', cookie: owner, body: { action: 'restore' } }).then(r => r.json())).user.status, 'suspended');
    const bulk = await request('/v1/users/bulk', { method: 'POST', cookie: owner, body: {
        ids: [String(app.person._id), String(app.owner._id)], action: 'active'
    } });
    assert.deepEqual((await bulk.json()).results.map(result => result.ok), [true, false]);

    const forgot = await request('/v1/auth/forgot', { method: 'POST', body: { email: registrant.email } });
    assert.equal(forgot.status, 202);
    for (let attempt = 0; delivered.length < 2 && attempt < 20; attempt++) {
        await new Promise(resolve => setTimeout(resolve, 25));
    }
    const reset = { method: 'POST', body: { code: codeFrom(delivered[1]), password: 'Updated test password 41' } };
    assert.equal((await request('/v1/auth/reset', reset)).status, 204);
    assert.equal((await request('/v1/auth/reset', reset)).status, 400);
    assert.equal((await request('/v1/me', { cookie: mine })).status, 401);
    const invited = await request('/v1/users/import', { method: 'POST', cookie: owner,
        body: { rows: [{ name: 'Invited Person', email: 'invited@example.test' }, { name: 'Invalid', email: 'invalid' }] } });
    assert.deepEqual((await invited.json()).results.map(result => result.ok), [true, false]);
    assert.equal(delivered[2].to[0].email, 'invited@example.test');

    const edited = await request(route, { method: 'PATCH', cookie: owner, body: { email: 'jordan-updated@example.test' } });
    assert.equal((await edited.json()).user.email, 'jordan-updated@example.test');
    assert.equal(delivered[3].to[0].email, 'jordan-updated@example.test');

    const setup = await request('/v1/me/two-factor/setup', { method: 'POST', cookie: admin, body: { password: testPassword } });
    assert.equal(setup.status, 200);
    const { secret } = await setup.json();
    const code = await generate({ secret });
    const enable = await request('/v1/me/two-factor/enable', { method: 'POST', cookie: admin, body: { code } });
    assert.equal(enable.status, 200);
    const { recoveryCodes } = await enable.json();
    assert.equal(recoveryCodes.length, 8);
    assert.equal((await request('/v1/me', { cookie: admin })).status, 401);
    const recover = { method: 'POST', body: { email: app.admin.email, password: testPassword, code: recoveryCodes[0] } };
    assert.equal((await request('/v1/auth/login', recover)).status, 200);
    assert.equal((await request('/v1/auth/login', recover)).status, 401);
    assert.equal((await request('/v1/settings', { method: 'PATCH', cookie: owner, body: { registrationEnabled: false } })).status, 200);
    assert.equal((await request('/v1/auth/register', { method: 'POST', body: { name: 'Registration closed' } })).status, 403);
    assert.equal((await request('/v1/auth/logout', { method: 'POST', cookie: owner })).status, 204);
    assert.equal((await request('/v1/me', { cookie: owner })).status, 401);
});

test('the isolated demo rejects state changes and export', { timeout: 180000 }, async t => {
    const app = await fixture({ demo: true });
    t.after(() => app.stop());
    const url = app.url + '/api/v1';
    const response = await fetch(url + '/auth/demo', { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: '{}' });
    const payload = await response.json();
    assert.equal(response.status, 200, payload.message);
    assert.equal(payload.demo, true);
    const headers = { Cookie: response.headers.get('set-cookie').split(';')[0] };
    assert.equal((await fetch(url + '/dashboard', { headers })).status, 200);
    assert.equal((await fetch(url + '/users/export', { headers })).status, 403);
    assert.equal((await fetch(url + '/users/' + app.person._id, { method: 'DELETE', headers })).status, 403);
});
