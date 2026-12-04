const crypto = require('node:crypto');
const { generateSecret, verify } = require('otplib');
const User = require('../models/User');
const { fail } = require('../utils/input');
const { hashToken } = require('../middleware/auth');

function key(config) {
    if (!config.secret) fail(503, 'Two-factor authentication is unavailable');
    return crypto.createHash('sha256').update('ums-totp:' + config.secret).digest();
}

function seal(secret, user, config) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', key(config), iv);
    cipher.setAAD(Buffer.from(String(user)));
    const ciphertext = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
    return [iv, cipher.getAuthTag(), ciphertext].map(part => part.toString('base64url')).join('.');
}

function unseal(value, user, config) {
    const [iv, tag, ciphertext] = value.split('.').map(part => Buffer.from(part, 'base64url'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key(config), iv);
    decipher.setAAD(Buffer.from(String(user)));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

async function check(secret, token) {
    if (typeof token !== 'string' || !/^\d{6}$/.test(token)) fail(401, 'Enter a valid authentication code');
    const epoch = Math.floor(Date.now() / 1000);
    const result = await verify({ secret, token, epoch });
    if (!result.valid) fail(401, 'Enter a valid authentication code');
    return Math.floor(epoch / 30);
}

async function useCode(user, token, config) {
    if (typeof token === 'string' && /^[a-fA-F0-9]{16}$/.test(token)) {
        const hash = hashToken(token.toLowerCase());
        const claim = await User.updateOne({
            _id: user._id, totpSecret: user.totpSecret, recoveryHashes: hash
        }, { $pull: { recoveryHashes: hash } }, { timestamps: false });
        if (!claim.modifiedCount) fail(401, 'Enter a valid authentication or recovery code');
        return;
    }
    const step = await check(unseal(user.totpSecret, user._id, config), token);
    const claim = await User.updateOne({
        _id: user._id, totpSecret: user.totpSecret,
        $or: [{ lastTotpStep: { $lt: step } }, { lastTotpStep: { $exists: false } }]
    }, { $set: { lastTotpStep: step } }, { timestamps: false });
    if (!claim.modifiedCount) fail(401, 'Wait for a new authentication code');
}

function newSetup(user, config) {
    const secret = generateSecret();
    return { secret, encrypted: seal(secret, user, config) };
}

function recoveryCodes() {
    return Array.from({ length: 8 }, () => crypto.randomBytes(8).toString('hex'));
}

module.exports = { newSetup, unseal, check, useCode, recoveryCodes };
