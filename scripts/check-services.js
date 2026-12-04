const mongoose = require('mongoose');
const nodemailer = require('nodemailer');
const { readConfig } = require('../config/env');

async function checkAtlas(config) {
    if (!config.mongoUri) throw new Error('Missing MONGO_URI');
    await mongoose.connect(config.mongoUri, { serverSelectionTimeoutMS: 8000, autoIndex: false, autoCreate: false });
    await mongoose.connection.db.command({ ping: 1 });
}

async function checkMail(config) {
    if (!config.from || (!config.brevoKey && !config.smtp)) throw new Error('Missing mail configuration');
    if (config.brevoKey) {
        const response = await fetch('https://api.brevo.com/v3/account', {
            headers: { 'api-key': config.brevoKey }, signal: AbortSignal.timeout(10000)
        });
        await response.body?.cancel();
        if (!response.ok) throw new Error('Provider authentication failed');
        return;
    }
    const timeouts = { connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000 };
    const client = typeof config.smtp === 'string' ? nodemailer.createTransport(config.smtp, timeouts) :
        nodemailer.createTransport({ ...config.smtp, ...timeouts });
    await client.verify();
}

async function verify() {
    const config = readConfig();
    const checks = [['Atlas database ping', checkAtlas], ['Email provider connection and authentication', checkMail]];
    const results = await Promise.allSettled(checks.map(([, check]) => check(config)));
    for (const [index, result] of results.entries()) {
        console.log(checks[index][0] + ': ' + (result.status === 'fulfilled' ? 'passed' : 'failed'));
        if (result.status === 'rejected') process.exitCode = 1;
    }
    await mongoose.disconnect();
}

verify().catch(() => {
    console.error('Service verification could not start. Check environment configuration.');
    process.exitCode = 1;
});
