const jwt = require('jsonwebtoken');
const crypto = require('node:crypto');
const User = require('../models/User');
const { Session, AuditEvent } = require('../models/Account');
const { fail } = require('../utils/input');

const cookie = 'ums_session';
const issuer = 'user-management-system';

function cookieOptions(config) {
    return { httpOnly: true, secure: config.production, sameSite: 'lax', path: '/api' };
}

async function startSession(req, res, user, remember) {
    const seconds = remember ? 30 * 86400 : 8 * 3600;
    const session = await Session.create({
        user: user._id,
        version: user.authVersion ?? 0,
        expiresAt: new Date(Date.now() + seconds * 1000),
        browser: req.get('user-agent')?.slice(0, 256)
    });
    const token = jwt.sign({ sid: String(session._id) }, req.app.locals.config.secret, {
        algorithm: 'HS256', subject: String(user._id), issuer, expiresIn: seconds
    });
    await AuditEvent.create({ actor: user._id, target: user._id, action: 'account.login' });
    const options = cookieOptions(req.app.locals.config);
    res.cookie(cookie, token, remember ? { ...options, maxAge: seconds * 1000 } : options);
}

async function protect(req, res, next) {
    const token = req.cookies[cookie] || /^Bearer ([^ ]+)$/.exec(req.get('authorization') ?? '')?.[1];
    if (!token) fail(401, 'Sign in to continue');
    let claims;
    try {
        claims = jwt.verify(token, req.app.locals.config.secret, { algorithms: ['HS256'], issuer });
    } catch {
        fail(401, 'Session expired or invalid');
    }
    const [session, user] = await Promise.all([
        Session.findOne({ _id: claims.sid, user: claims.sub, expiresAt: { $gt: new Date() } }),
        User.findById(claims.sub)
    ]);
    if (!session || !user || user.status !== 'active' || session.version !== user.authVersion) {
        fail(401, 'Session expired or invalid');
    }
    if (!user.lastActiveAt || Date.now() - user.lastActiveAt.getTime() > 300000) {
        await User.updateOne({ _id: user._id }, { $max: { lastActiveAt: new Date() } }, { timestamps: false });
    }
    req.user = user;
    req.session = session;
    next();
}

function staff(req, res, next) {
    if (!['admin', 'super_admin'].includes(req.user.role) || !req.user.verifiedAt) {
        fail(403, 'Administrator access required');
    }
    next();
}

function hashToken(value) {
    return crypto.createHash('sha256').update(value).digest('hex');
}

module.exports = { cookie, cookieOptions, protect, staff, startSession, hashToken };
