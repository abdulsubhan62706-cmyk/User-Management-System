const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const mongoose = require('mongoose');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const { rateLimit } = require('express-rate-limit');
const { readConfig } = require('./config/env');
const connectDB = require('./config/db');

function createApp(config) {
    const app = express();
    app.locals.config = config;
    app.set('trust proxy', config.proxy);
    app.use(helmet({ contentSecurityPolicy: { directives: {
        imgSrc: ["'self'", 'data:'], upgradeInsecureRequests: config.production ? [] : null
    } } }));
    app.use('/api', cors({ origin: config.origin, credentials: true }));
    app.use('/api', (req, res, next) => {
        res.set('Cache-Control', 'no-store');
        const origin = req.get('origin');
        if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
            ((origin && origin !== config.origin) || req.get('sec-fetch-site') === 'cross-site')) {
            return res.status(403).json({ message: 'Request origin is not allowed' });
        }
        next();
    });
    app.use('/api', rateLimit({
        limit: 240, windowMs: 60000, standardHeaders: 'draft-8', legacyHeaders: false,
        message: { message: 'Too many requests. Try again shortly.' }
    }));
    app.use('/api', express.json({ limit: '128kb', inflate: false }), cookieParser());
    app.get('/api/health', (req, res) => {
        const connected = mongoose.connection.readyState === 1 && app.locals.ready !== false;
        res.status(connected ? 200 : 503).json({ status: connected ? 'ready' : 'degraded', database: connected ? 'connected' : 'unavailable' });
    });
    app.get('/api/openapi.json', (req, res) => res.json(require('./openapi.json')));
    const api = require('./routes/api')();
    app.use('/api/v1', api);
    app.use('/api', api);
    app.use('/api', (req, res) => res.status(404).json({ message: 'Endpoint not found' }));
    const dist = path.join(__dirname, 'dist');
    if (fs.existsSync(path.join(dist, 'index.html'))) {
        app.use(express.static(dist));
        app.get('/{*path}', (req, res) => res.sendFile(path.join(dist, 'index.html')));
    } else {
        app.get('/', (req, res) => res.json({ application: 'User Management System', health: '/api/health' }));
    }
    app.use((error, req, res, next) => {
        if (res.headersSent) return next(error);
        const status = error.code === 11000 || error.name === 'VersionError' ? 409 :
            error.name === 'ValidationError' ? 400 : error.status ?? 500;
        if (status >= 500) console.error(JSON.stringify({ event: 'request.failed', method: req.method, status, code: error.name }));
        const message = error.code === 11000 ? 'Email already registered' :
            error.name === 'VersionError' ? 'This record changed. Refresh and try again.' :
            status === 500 ? 'An unexpected error occurred' :
            error.type ? 'Request body is invalid or exceeds the size limit' : error.message;
        res.status(status).json({ message });
    });
    return app;
}

function start(config = readConfig()) {
    const app = createApp(config);
    app.locals.ready = false;
    const server = app.listen(config.port, () => console.log(JSON.stringify({ event: 'http.listening', port: server.address().port })));
    let retry;
    let stopping = false;
    async function connect() {
        try {
            const database = await connectDB(config.mongoUri);
            if (config.demo && !database.name.endsWith('_demo')) {
                await mongoose.disconnect();
                throw new Error('Invalid demo database');
            }
            app.locals.ready = true;
            console.log(JSON.stringify({ event: 'database.connected' }));
        } catch (error) {
            console.error(JSON.stringify({ event: 'database.connection_failed', code: error.name, retrySeconds: 15 }));
            if (!stopping) retry = setTimeout(connect, 15000);
        }
    }
    if (config.mongoUri) connect();
    else console.warn(JSON.stringify({ event: 'database.unconfigured', variable: 'MONGO_URI' }));
    for (const signal of ['SIGINT', 'SIGTERM']) {
        process.once(signal, () => {
            stopping = true;
            clearTimeout(retry);
            server.close(() => mongoose.disconnect().catch(() => { process.exitCode = 1; }));
        });
    }
    return server;
}

if (require.main === module) {
    try { start(); }
    catch (error) {
        console.error(JSON.stringify({ event: 'configuration.invalid', message: error.message }));
        process.exitCode = 1;
    }
}

module.exports = { createApp, start };
