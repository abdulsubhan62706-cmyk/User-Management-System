const express = require('express');
const bcrypt = require('bcryptjs');
const sharp = require('sharp');
const { rateLimit } = require('express-rate-limit');
const { AuditEvent } = require('../models/Account');
const User = require('../models/User');
const { protect, hashToken } = require('../middleware/auth');
const { fail, password } = require('../utils/input');
const { newSetup, unseal, check, useCode, recoveryCodes } = require('../services/totp');

const router = express.Router();
const limit = rateLimit({ limit: 10, windowMs: 15 * 60000, legacyHeaders: false });

router.put('/avatar', protect, async (req, res) => {
    const encoded = req.body?.data;
    if (typeof encoded !== 'string' || encoded.length > 87384 || !/^[A-Za-z0-9+/]+={0,2}$/.test(encoded)) {
        fail(400, 'Choose a PNG or JPEG under 64 KB');
    }
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.length > 65536) fail(400, 'Choose a PNG or JPEG under 64 KB');
    let avatar;
    try {
        const image = sharp(bytes, { limitInputPixels: 4096 * 4096 });
        const { format } = await image.metadata();
        if (!['png', 'jpeg'].includes(format)) fail(400, 'Unsupported image format');
        avatar = await image.rotate().resize(256, 256, { fit: 'cover' }).webp().toBuffer();
    } catch {
        fail(400, 'Choose a valid PNG or JPEG up to 4096 × 4096 pixels');
    }
    await User.updateOne({ _id: req.user._id }, { avatar, hasAvatar: true });
    res.sendStatus(204);
});

router.get('/avatar', protect, async (req, res) => {
    const user = await User.findById(req.user._id).select('+avatar');
    if (!user?.avatar) fail(404, 'No profile photo');
    res.type('image/webp').send(user.avatar);
});

async function confirmPassword(req, user) {
    if (!await bcrypt.compare(password(req.body?.password, 1), user.password)) {
        fail(400, 'Current password is incorrect');
    }
}

router.post('/two-factor/setup', limit, protect, async (req, res) => {
    const user = await User.findById(req.user._id).select('+password');
    if (user.twoFactorEnabled) fail(409, 'Two-factor authentication is already enabled');
    await confirmPassword(req, user);
    const { secret, encrypted } = newSetup(user._id, req.app.locals.config);
    user.totpPending = encrypted;
    user.totpPendingUntil = new Date(Date.now() + 10 * 60000);
    await user.save();
    res.json({ secret });
});

router.post('/two-factor/enable', limit, protect, async (req, res) => {
    const user = await User.findById(req.user._id).select('+totpPending +totpPendingUntil');
    if (user.twoFactorEnabled || !user.totpPending || user.totpPendingUntil <= new Date()) {
        fail(409, 'Start a new setup to enable two-factor authentication');
    }
    const step = await check(unseal(user.totpPending, user._id, req.app.locals.config), req.body?.code);
    user.totpSecret = user.totpPending;
    user.totpPending = undefined;
    user.totpPendingUntil = undefined;
    user.twoFactorEnabled = true;
    user.lastTotpStep = step;
    const codes = recoveryCodes();
    user.recoveryHashes = codes.map(hashToken);
    user.authVersion += 1;
    await user.save();
    await AuditEvent.create({ actor: user._id, target: user._id, action: 'account.two_factor_enabled' });
    res.json({ recoveryCodes: codes });
});

router.post('/two-factor/disable', limit, protect, async (req, res) => {
    const user = await User.findById(req.user._id).select('+password +totpSecret');
    if (!user.twoFactorEnabled) fail(409, 'Two-factor authentication is already disabled');
    await confirmPassword(req, user);
    await useCode(user, req.body?.code, req.app.locals.config);
    user.twoFactorEnabled = false;
    user.totpSecret = undefined;
    user.lastTotpStep = undefined;
    user.recoveryHashes = undefined;
    user.authVersion += 1;
    await user.save();
    await AuditEvent.create({ actor: user._id, target: user._id, action: 'account.two_factor_disabled' });
    res.sendStatus(204);
});

module.exports = router;
