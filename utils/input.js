const validator = require('validator');
const mongoose = require('mongoose');

function fail(status, message) {
    throw Object.assign(new Error(message), { status });
}

function string(value, label, max, min = 1) {
    if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
        fail(400, label + ' is invalid');
    }
    return value.trim();
}

function email(value) {
    const normalized = string(value, 'Email', 254).toLowerCase();
    if (!validator.isEmail(normalized)) fail(400, 'Email is invalid');
    return normalized;
}

function password(value, min = 12) {
    if (typeof value !== 'string' || value.length < min || Buffer.byteLength(value) > 72) {
        fail(400, 'Password must contain at least ' + min + ' characters and at most 72 bytes');
    }
    return value;
}

function id(value) {
    if (!mongoose.isObjectIdOrHexString(value)) fail(400, 'Invalid user or session ID');
    return value;
}

function choice(value, options, label) {
    if (!options.includes(value)) fail(400, label + ' is invalid');
    return value;
}

function publicUser(user) {
    return {
        _id: user._id, name: user.name, email: user.email, role: user.role ?? 'user',
        status: user.status ?? 'active', twoFactorEnabled: user.twoFactorEnabled, hasAvatar: user.hasAvatar, verifiedAt: user.verifiedAt,
        lastActiveAt: user.lastActiveAt, createdAt: user.createdAt, updatedAt: user.updatedAt
    };
}

module.exports = { fail, string, email, password, id, choice, publicUser };
