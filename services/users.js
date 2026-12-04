const User = require('../models/User');
const { AuditEvent } = require('../models/Account');
const input = require('../utils/input');

function canManage(actor, target) {
    return !actor._id.equals(target._id) && target.role !== 'super_admin' &&
        (actor.role === 'super_admin' || (actor.role === 'admin' && target.role === 'user'));
}

function date(value, label) {
    const text = input.string(value, label, 10, 10);
    const parsed = new Date(text + 'T00:00:00Z');
    if (!Number.isFinite(+parsed) || parsed.toISOString().slice(0, 10) !== text) input.fail(400, label + ' is invalid');
    return parsed;
}

function filterFrom(query) {
    const filter = {};
    if (query.role) {
        const role = input.choice(query.role, User.roles, 'Role');
        if (role === 'user') filter.$and = [{ $or: [{ role }, { role: { $exists: false } }] }];
        else filter.role = role;
    }
    if (query.status === 'active') {
        filter.$and ??= [];
        filter.$and.push({ $or: [{ status: 'active' }, { status: { $exists: false } }] });
    } else {
        filter.status = query.status ? input.choice(query.status, User.statuses, 'Status') : { $ne: 'deleted' };
    }
    if (query.search) {
        const escaped = input.string(query.search, 'Search', 120).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        const match = new RegExp(escaped, 'i');
        filter.$or = [{ name: match }, { email: match }];
    }
    if (query.from || query.to) {
        filter.createdAt = {};
        if (query.from) filter.createdAt.$gte = date(query.from, 'Start date');
        if (query.to) filter.createdAt.$lt = new Date(+date(query.to, 'End date') + 86400000);
        if (filter.createdAt.$gte >= filter.createdAt.$lt) input.fail(400, 'End date precedes start date');
    }
    return filter;
}

async function getTarget(req) {
    const target = await User.findById(input.id(req.params.id));
    if (!target) input.fail(404, 'User not found');
    return target;
}

async function changeUser(actor, target, body) {
    if (!canManage(actor, target)) input.fail(403, 'You cannot change this account');
    const action = body.action;
    if (action === 'restore') {
        if (target.status !== 'deleted') input.fail(409, 'Only deleted accounts can be restored');
        target.status = target.previousStatus ?? 'inactive';
        target.previousStatus = undefined;
    } else {
        if (target.status === 'deleted') input.fail(409, 'Restore this account first');
        if (action === 'delete') {
            target.previousStatus = target.status;
            target.status = 'deleted';
        } else if (action) {
            target.status = input.choice(action, ['active', 'inactive', 'suspended'], 'Account action');
        }
    }
    if (body.name !== undefined) target.name = input.string(body.name, 'Name', 120);
    if (body.email !== undefined) target.email = input.email(body.email);
    if (target.isModified('email')) target.verifiedAt = undefined;
    if (body.role !== undefined) {
        if (actor.role !== 'super_admin') input.fail(403, 'Only a super administrator can change roles');
        target.role = input.choice(body.role, ['user', 'admin'], 'Role');
    }
    if (target.isModified('status') || target.isModified('role') || target.isModified('email')) target.authVersion += 1;
    await target.save();
    await AuditEvent.create({ actor: actor._id, target: target._id, action: 'user.' + (action || 'updated') });
    return input.publicUser(target);
}

module.exports = { canManage, filterFrom, getTarget, changeUser };
