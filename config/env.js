const path = require('node:path');
require('dotenv').config({ path: path.join(__dirname, '../.env'), quiet: true });

function readConfig(env = process.env) {
    const production = env.NODE_ENV === 'production';
    const port = Number(env.PORT ?? 5000);
    const demo = env.DEMO_MODE === 'true';
    const appOrigin = env.APP_ORIGIN || env.RENDER_EXTERNAL_URL;
    if (demo && !env.MONGO_URI?.match(/\/[A-Za-z0-9_-]+_demo(?:\?|$)/)) throw new Error('DEMO_MODE requires a separate database ending in _demo');
    if (!Number.isInteger(port) || port < 0 || port > 65535) throw new Error('PORT is invalid');
    if (env.MONGO_URI && !/^mongodb(?:\+srv)?:\/\//.test(env.MONGO_URI)) {
        throw new Error('MONGO_URI must be a MongoDB connection string');
    }
    const smtp = env.SMTP_URL || (env.SMTP_USER && env.SMTP_PASS ? {
        host: 'smtp-relay.brevo.com',
        port: Number(env.SMTP_PORT || 587),
        secure: env.SMTP_PORT === '465',
        requireTLS: true,
        auth: { user: env.SMTP_USER, pass: env.SMTP_PASS }
    } : undefined);
    if (production && (!env.MONGO_URI || !appOrigin || (env.JWT_SECRET?.length ?? 0) < 32 ||
        new URL(appOrigin).protocol !== 'https:' || (!demo && ((!smtp && !env.BREVO_API_KEY) || !env.MAIL_FROM)))) {
        throw new Error('Production requires MONGO_URI, a 32-character JWT_SECRET, HTTPS APP_ORIGIN and a configured mail provider');
    }
    return {
        production, demo, port, mongoUri: env.MONGO_URI, secret: env.JWT_SECRET,
        origin: new URL(appOrigin || 'http://localhost:5173').origin,
        smtp, brevoKey: env.BREVO_API_KEY, from: env.MAIL_FROM, demoEmail: env.DEMO_EMAIL,
        proxy: env.TRUST_PROXY === '1' ? 1 : false
    };
}

module.exports = { readConfig };
