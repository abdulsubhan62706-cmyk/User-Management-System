const bcrypt = require('bcryptjs');
const crypto = require('node:crypto');
const mongoose = require('mongoose');
const { readConfig } = require('../config/env');
const connect = require('../config/db');
const User = require('../models/User');
const { AuditEvent } = require('../models/Account');
const { email, password, string } = require('../utils/input');

async function provision() {
    const config = readConfig();
    if (!config.mongoUri) throw new Error('Set MONGO_URI before provisioning');
    const identity = email(config.demo ? config.demoEmail : process.env.PROVISION_EMAIL);
    const name = string(process.env.PROVISION_NAME, 'Name', 120);
    const secret = config.demo ? crypto.randomBytes(32).toString('base64url') : password(process.env.PROVISION_PASSWORD);
    await connect(config.mongoUri);

    if (config.demo && !mongoose.connection.name.endsWith('_demo')) {
        throw new Error('Demo provisioning requires a separate database ending in _demo');
    }
    const role = config.demo ? 'admin' : 'super_admin';
    if (await User.exists({ email: identity })) throw new Error('That email is already registered');
    await User.create({ name, email: identity, role, verifiedAt: new Date(), password: await bcrypt.hash(secret, 12) });
    console.log('Created ' + role);
    if (!config.demo) return;

    const passwordHash = await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 12);
    const names = ['Avery Morgan', 'Jordan Lee', 'Riley Brooks', 'Taylor Reed', 'Casey Chen', 'Sam Rivera', 'Drew Patel', 'Robin Miller'];
    const people = Array.from({ length: 64 }, (_, index) => ({
        name: names[index % names.length] + ' ' + (index + 1),
        email: 'person-' + (index + 1) + '@example.test',
        password: passwordHash,
        createdAt: new Date(Date.now() - (index * 0.77 + 0.5) * 86400000),
        status: index % 13 === 0 ? 'suspended' : index % 7 === 0 ? 'inactive' : 'active',
        role: index % 15 === 0 ? 'admin' : 'user'
    }));
    const users = await User.insertMany(people, { ordered: false });
    await AuditEvent.insertMany(users.slice(0, 20).map((user, index) => ({
        actor: user._id, target: user._id, action: 'account.login',
        createdAt: new Date(Date.now() - (index * 0.58 + 0.2) * 86400000)
    })));
    console.log('Seeded ' + users.length + ' synthetic demo users');
}

provision().catch(error => {
    console.error(error.status ? error.message : 'Provisioning failed (' + error.name + ')');
    process.exitCode = 1;
}).finally(() => mongoose.disconnect());
