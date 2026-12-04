const express = require('express');
const mongoose = require('mongoose');
const { rateLimit } = require('express-rate-limit');
const User = require('../models/User');
const { Session, AuditEvent, Settings } = require('../models/Account');
const auth = require('../controllers/authController');
const { protect, staff, startSession, cookie, cookieOptions } = require('../middleware/auth');
const { filterFrom } = require('../services/users');
const { fail, id, publicUser, string } = require('../utils/input');

function createRouter() {
    const router = express.Router();
    const authLimit = rateLimit({
        limit: 12, windowMs: 15 * 60000, standardHeaders: 'draft-8', legacyHeaders: false,
        message: { message: 'Too many attempts. Try again later.' }
    });

    router.use((req, res, next) => {
        if (mongoose.connection.readyState !== 1 || req.app.locals.ready === false) fail(503, 'Database is unavailable');
        if (req.app.locals.config.demo && !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
            !['/auth/login', '/auth/logout', '/auth/demo', '/users/login'].includes(req.path)) {
            fail(403, 'This demo workspace is read-only');
        }
        next();
    });
    router.post(['/auth/register', '/users'], authLimit, (req, res, next) => {
        if (req.path === '/users' && (req.baseUrl.endsWith('/v1') || req.cookies.ums_session || req.get('authorization'))) return next();
        return auth.register(req, res);
    });
    router.post(['/auth/login', '/users/login'], authLimit, auth.login);
    router.get('/info', async (req, res) => {
        const { demo, demoEmail } = req.app.locals.config;
        const settings = await Settings.findById('workspace');
        res.json({ demo: !!(demo && demoEmail), registrationEnabled: !demo && settings?.registrationEnabled !== false });
    });
    router.post('/auth/demo', authLimit, async (req, res) => {
        const config = req.app.locals.config;
        if (!config.demo || !config.demoEmail) fail(404, 'Demo is unavailable');
        const user = await User.findOne({ email: config.demoEmail, role: 'admin', status: 'active' });
        if (!user?.verifiedAt || user.twoFactorEnabled) fail(503, 'Demo is unavailable');
        await startSession(req, res, user, false);
        res.json({ user: publicUser(user), demo: true });
    });
    router.post('/auth/forgot', authLimit, (req, res) => auth.requestLink(req, res, 'reset'));
    router.post('/auth/resend', authLimit, (req, res) => auth.requestLink(req, res, 'verify'));
    router.post('/auth/reset', authLimit, (req, res) => auth.consumeLink(req, res, 'reset'));
    router.post('/auth/verify', authLimit, (req, res) => auth.consumeLink(req, res, 'verify'));
    router.post('/auth/logout', protect, auth.logout);
    router.post('/auth/password', authLimit, protect, auth.changePassword);
    router.get('/session', async (req, res) => {
        if (!req.cookies[cookie]) return res.json({ user: null });
        try {
            await protect(req, res, () => res.json({ user: publicUser(req.user), demo: req.app.locals.config.demo }));
        } catch (error) {
            if (error.status !== 401) throw error;
            res.clearCookie(cookie, cookieOptions(req.app.locals.config)).json({ user: null });
        }
    });
    router.get('/me', protect, (req, res) => res.json({ user: publicUser(req.user), demo: req.app.locals.config.demo }));
    router.patch('/me', protect, async (req, res) => {
        req.user.name = string(req.body?.name, 'Name', 120);
        await req.user.save();
        res.json({ user: publicUser(req.user) });
    });
    router.get('/me/sessions', protect, async (req, res) => {
        const sessions = await Session.find({
            user: req.user._id, version: req.user.authVersion, expiresAt: { $gt: new Date() }
        }).select('createdAt expiresAt browser').sort({ createdAt: -1 }).limit(100);
        res.json({ sessions, current: req.session._id });
    });
    router.delete('/me/sessions/:id', protect, async (req, res) => {
        const session = await Session.findOneAndDelete({ _id: id(req.params.id), user: req.user._id });
        if (!session) fail(404, 'Session not found');
        res.sendStatus(204);
    });
    router.get('/me/activity', protect, async (req, res) => {
        res.json({ events: await AuditEvent.find({ target: req.user._id }).sort({ createdAt: -1 }).limit(50) });
    });
    router.use('/me', require('./profile'));
    router.use('/users', require('./userRoutes'));
    router.get('/me/notifications', protect, async (req, res) => {
        const events = await AuditEvent.find({ target: req.user._id, action: { $ne: 'account.login' } })
            .sort({ createdAt: -1 }).limit(25);
        res.json({ events, readAt: req.user.notificationsReadAt });
    });
    router.post('/me/notifications/read', protect, async (req, res) => {
        await User.updateOne({ _id: req.user._id }, { $max: { notificationsReadAt: new Date() } }, { timestamps: false });
        res.sendStatus(204);
    });
    router.get('/audit', protect, staff, async (req, res) => {
        res.json({ events: await AuditEvent.find().sort({ createdAt: -1 }).limit(100) });
    });
    router.get('/settings', protect, staff, async (req, res) => {
        if (req.user.role !== 'super_admin') fail(403, 'Super administrator access required');
        const settings = await Settings.findById('workspace');
        res.json({ registrationEnabled: settings?.registrationEnabled !== false });
    });
    router.patch('/settings', protect, staff, async (req, res) => {
        if (req.user.role !== 'super_admin') fail(403, 'Super administrator access required');
        const registrationEnabled = req.body?.registrationEnabled;
        if (typeof registrationEnabled !== 'boolean') fail(400, 'Provide a valid registration setting');
        await Settings.updateOne({ _id: 'workspace' }, { registrationEnabled }, { upsert: true });
        await AuditEvent.create({ actor: req.user._id, action: registrationEnabled ? 'settings.registration_opened' : 'settings.registration_closed' });
        res.json({ registrationEnabled });
    });
    router.get(['/dashboard', '/dashboard/report'], protect, staff, async (req, res) => {
        if (req.path.endsWith('/report') && req.app.locals.config.demo) fail(403, 'Reports are disabled in the demo');
        const dates = filterFrom({ from: req.query.from, to: req.query.to }).createdAt;
        const end = dates?.$lt ?? new Date();
        const start = dates?.$gte ?? new Date(+end - 30 * 86400000);
        if (+end <= +start || +end - +start > 366 * 86400000) fail(400, 'Select a date range of at most 366 days');
        const previous = new Date(+start - (+end - +start));
        const range = { $gte: start, $lt: end };
        const [distribution, registrations, prevCount, activity, recent, events] = await Promise.all([
            User.aggregate([
                { $match: { status: { $ne: 'deleted' } } },
                { $group: { _id: { role: { $ifNull: ['$role', 'user'] }, status: { $ifNull: ['$status', 'active'] } }, count: { $sum: 1 } } }
            ]),
            User.aggregate([
                { $match: { status: { $ne: 'deleted' }, createdAt: range } },
                { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
                { $sort: { _id: 1 } }
            ]),
            User.countDocuments({ status: { $ne: 'deleted' }, createdAt: { $gte: previous, $lt: start } }),
            AuditEvent.aggregate([
                { $match: { createdAt: range, action: 'account.login' } },
                { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt' } }, count: { $sum: 1 } } },
                { $sort: { _id: 1 } }
            ]),
            User.find({ status: { $ne: 'deleted' }, createdAt: range }).sort({ createdAt: -1 }).limit(5),
            AuditEvent.find({ createdAt: range }).sort({ createdAt: -1 }).limit(6)
        ]);
        const statuses = { active: 0, inactive: 0, suspended: 0 };
        const roles = { user: 0, admin: 0, super_admin: 0 };
        for (const row of distribution) {
            statuses[row._id.status] += row.count;
            roles[row._id.role] += row.count;
        }
        const total = Object.values(statuses).reduce((a, b) => a + b, 0);
        const newUsers = registrations.reduce((sum, row) => sum + row.count, 0);
        const growth = prevCount ? (newUsers - prevCount) / prevCount * 100 : null;
        function dailyCounts(rows) {
            const countByDate = new Map(rows.map(row => [row._id, row.count]));
            const date = new Date(start);
            date.setUTCHours(0, 0, 0, 0);
            const points = [];
            while (+date < +end) {
                const day = date.toISOString().slice(0, 10);
                points.push({ _id: day, count: countByDate.get(day) ?? 0 });
                date.setUTCDate(date.getUTCDate() + 1);
            }
            return points;
        }
        const trends = { registrations: dailyCounts(registrations), activity: dailyCounts(activity) };
        if (req.path.endsWith('/report')) {
            return res.attachment('user-analytics.json').json({
                range: { from: start, to: end }, total, statuses, roles, newUsers, growth, ...trends
            });
        }
        res.json({ total, statuses, roles, newUsers, growth, ...trends, recent: recent.map(publicUser), events });
    });
    return router;
}

module.exports = createRouter;
