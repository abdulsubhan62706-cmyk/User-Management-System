const path = require('node:path');
if (process.platform === 'win32') {
    process.env.MONGOMS_DOWNLOAD_DIR ??= path.join(__dirname, '../node_modules/.cache/mongodb-binaries');
}
const { MongoMemoryServer } = require('mongodb-memory-server');
const bcrypt = require('bcryptjs');
const mongoose = require('mongoose');
const { createApp } = require('../server');
const connect = require('../config/db');
const User = require('../models/User');
const { AuditEvent } = require('../models/Account');


const testPassword = 'Local fixture password 42';

async function fixture({ port = 0, origin, demo = false, mail = false } = {}) {
    const mongo = await MongoMemoryServer.create();
    const uri = mongo.getUri(demo ? 'fixture_demo' : 'fixture');
    try {
        await connect(uri);

        const hash = await bcrypt.hash(testPassword, 4);
        const [owner, person, admin] = await User.create([
            { name: 'Test Owner', email: 'owner@example.test', password: hash, verifiedAt: new Date(), role: 'super_admin' },
            { name: 'Jordan Example', email: 'jordan@example.test', password: hash, verifiedAt: new Date() },
            { name: 'Test Admin', email: 'admin@example.test', password: hash, verifiedAt: new Date(), role: 'admin' }
        ]);
        if (process.env.CAPTURE_SCREENSHOTS === '1') {
            const names = ['Avery Morgan', 'Casey Rivera', 'Taylor Reed', 'Morgan Chen', 'Drew Patel', 'Riley Brooks'];
            const people = await User.insertMany(Array.from({ length: 90 }, (_, index) => ({
                name: names[index % names.length] + (index < names.length ? '' : ' ' + (index + 1)),
                email: 'fixture-' + index + '@example.test', password: hash,
                role: index % 19 === 0 ? 'admin' : 'user',
                status: index % 11 === 0 ? 'suspended' : index % 6 === 0 ? 'inactive' : 'active',
                createdAt: new Date(Date.now() - (index < 45 ? index * 0.55 + (index % 5) * 0.15 : 31 + (index - 45) * 0.6) * 86400000)
            })));
            await AuditEvent.insertMany(people.slice(0, 42).map((user, index) => ({
                actor: user._id, target: user._id, action: 'account.login',
                createdAt: new Date(Date.now() - (index * 0.46 + (index % 7) * 0.17) * 86400000)
            })));
        }
        const config = {
            origin: origin ?? 'http://localhost:5173', secret: 'temporary-test-signing-key-never-deployed', demo,
            ...(mail && { brevoKey: 'fake-for-local-fixture', from: 'console@example.test' }),
            ...(demo && { demoEmail: admin.email })
        };
        const server = await new Promise((resolve, reject) => {
            const instance = createApp(config).listen(port, () => resolve(instance));
            instance.on('error', reject);
        });
        return { owner, person, admin, url: 'http://localhost:' + server.address().port, async stop() {
            await new Promise(resolve => server.close(resolve));
            await mongoose.disconnect();
            await mongo.stop();
        } };
    } catch (error) {
        await mongoose.disconnect();
        await mongo.stop();
        throw error;
    }
}

module.exports = { fixture, testPassword };
