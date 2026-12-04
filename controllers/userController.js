const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const User = require('../models/User');
const { AuditEvent } = require('../models/Account');
const input = require('../utils/input');
const { filterFrom, getTarget, changeUser } = require('../services/users');
const { sendLink } = require('./authController');

async function invite(req, body) {
    const config = req.app.locals.config;
    if ((!config.smtp && !config.brevoKey) || !config.from) input.fail(503, 'Email delivery must be configured to invite users');
    const user = await User.create({
        name: input.string(body.name, 'Name', 120), email: input.email(body.email),
        password: await bcrypt.hash(crypto.randomBytes(32).toString('base64url'), 12)
    });
    await AuditEvent.create({ actor: req.user._id, target: user._id, action: 'user.invited' });
    await sendLink(config, user, 'reset');
    return input.publicUser(user);
}

async function getUsers(req, res) {
    const filter = filterFrom(req.query);
    const page = Number(req.query.page ?? 1);
    const limit = Number(req.query.limit ?? 15);
    if (!Number.isSafeInteger(page) || page < 1 || page > 10000 || !Number.isInteger(limit) || limit < 1 || limit > 100) {
        input.fail(400, 'Invalid pagination');
    }
    const field = input.choice(req.query.sort ?? 'createdAt', ['createdAt', 'name', 'email', 'lastActiveAt'], 'Sort field');
    const order = input.choice(req.query.order ?? 'desc', ['asc', 'desc'], 'Sort order') === 'asc' ? 1 : -1;
    const [users, total] = await Promise.all([
        User.find(filter).sort({ [field]: order, _id: order }).skip((page - 1) * limit).limit(limit),
        User.countDocuments(filter)
    ]);
    res.json({ users: users.map(input.publicUser), total, page, limit });
}

async function getUserById(req, res) {
    const user = await getTarget(req);
    const events = await AuditEvent.find({ target: user._id }).sort({ createdAt: -1 }).limit(30);
    res.json({ user: input.publicUser(user), events });
}

async function updateUser(req, res) {
    const target = await getTarget(req);
    const config = req.app.locals.config;
    const body = req.body ?? {};
    const emailChanged = body.email !== undefined && input.email(body.email) !== target.email;
    if (emailChanged && ((!config.smtp && !config.brevoKey) || !config.from)) {
        input.fail(503, 'Email delivery must be configured to change an address');
    }
    const user = await changeUser(req.user, target, body);
    if (emailChanged) await sendLink(config, target, 'verify');
    res.json({ user });
}

async function deleteUser(req, res) {
    await changeUser(req.user, await getTarget(req), { action: 'delete' });
    res.sendStatus(204);
}

async function bulk(req, res) {
    const { ids, action } = req.body ?? {};
    if (!Array.isArray(ids) || ids.length < 1 || ids.length > 50) input.fail(400, 'Select between 1 and 50 accounts');
    const uniqueIds = [...new Set(ids.map(input.id))];
    input.choice(action, ['active', 'inactive', 'suspended', 'delete', 'restore'], 'Account action');
    const results = [];
    for (const id of uniqueIds) {
        const target = await User.findById(id);
        try {
            if (!target) input.fail(404, 'User not found');
            await changeUser(req.user, target, { action });
            results.push({ id, ok: true });
        } catch (error) {
            if (!error.status && error.name !== 'VersionError') throw error;
            results.push({ id, ok: false, message: error.status ? error.message : 'Account changed concurrently' });
        }
    }
    res.json({ results });
}

function csvCell(value) {
    const text = String(value ?? '');
    const safe = /^\s*[=+@-]|^[\t\r\n]/.test(text) ? "'" + text : text;
    return '"' + safe.replaceAll('"', '""') + '"';
}

async function exportUsers(req, res) {
    const users = await User.find(filterFrom(req.query)).sort({ _id: 1 }).limit(10001);
    if (users.length > 10000) input.fail(400, 'Narrow the filters to export up to 10,000 users');
    await AuditEvent.create({ actor: req.user._id, action: 'user.exported' });
    const keys = ['name', 'email', 'role', 'status', 'createdAt', 'lastActiveAt'];
    const rows = users.map(user => {
        const record = input.publicUser(user);
        return keys.map(key => csvCell(record[key] instanceof Date ? record[key].toISOString() : record[key])).join(',');
    });
    res.attachment('users.csv').type('text/csv').send([keys.join(','), ...rows].join('\r\n'));
}

async function importUsers(req, res) {
    const rows = req.body?.rows;
    if (!Array.isArray(rows) || !rows.length || rows.length > 50) input.fail(400, 'Supply between 1 and 50 rows');
    const results = [];
    for (const [index, row] of rows.entries()) {
        try {
            await invite(req, row ?? {});
            results.push({ row: index + 2, ok: true });
        } catch (error) {
            if (!error.status && error.code !== 11000) throw error;
            results.push({ row: index + 2, ok: false, message: error.code === 11000 ? 'Email already registered' : error.message });
        }
    }
    res.json({ results });
}

module.exports = { invite, getUsers, getUserById, updateUser, deleteUser, bulk, exportUsers, importUsers };
