const crypto = require('node:crypto');
const bcrypt = require('bcryptjs');
const nodemailer = require('nodemailer');
const User = require('../models/User');
const { Session, AccountToken, AuditEvent, Settings } = require('../models/Account');
const { cookie, cookieOptions, startSession, hashToken } = require('../middleware/auth');
const input = require('../utils/input');
const { useCode } = require('../services/totp');

const dummyHash = bcrypt.hashSync(crypto.randomBytes(32).toString('hex'), 12);

async function sendLink(config, user, purpose) {
    if ((!config.smtp && !config.brevoKey) || !config.from) return;
    const code = crypto.randomBytes(32).toString('base64url');
    await AccountToken.create({
        user: user._id, email: user.email, version: user.authVersion ?? 0,
        hash: hashToken(code), purpose, expiresAt: new Date(Date.now() + 30 * 60000)
    });
    const title = purpose === 'verify' ? 'Verify your email' : 'Reset your password';
    const link = new URL('/#' + purpose + '=' + code, config.origin);
    try {
        const message = {
            from: config.from, to: user.email, subject: title,
            text: title + ' using this link, which expires in 30 minutes:\n' + link
        };
        if (config.brevoKey) {
            const response = await fetch('https://api.brevo.com/v3/smtp/email', {
                method: 'POST', headers: { 'api-key': config.brevoKey, 'Content-Type': 'application/json' },
                body: JSON.stringify({ sender: { email: message.from }, to: [{ email: message.to }],
                    subject: message.subject, textContent: message.text }), signal: AbortSignal.timeout(10000)
            });
            if (!response.ok) throw new Error('Mail provider rejected request');
        } else {
            const timeouts = { connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 10000 };
            const transport = typeof config.smtp === 'string' ? nodemailer.createTransport(config.smtp, timeouts) :
                nodemailer.createTransport({ ...config.smtp, ...timeouts });
            await transport.sendMail(message);
        }
    } catch {
        console.error(JSON.stringify({ event: 'mail.delivery_failed', purpose }));
    }
}

async function register(req, res) {
    const settings = await Settings.findById('workspace');
    if (settings?.registrationEnabled === false) input.fail(403, 'Public registration is closed');
    const body = req.body ?? {};
    const name = input.string(body.name, 'Name', 120);
    const email = input.email(body.email);
    const password = await bcrypt.hash(input.password(body.password), 12);
    const alreadyExists = await User.exists({ email });
    if (alreadyExists) input.fail(409, 'Email already registered');
    const user = await User.create({ name, email, password });
    await sendLink(req.app.locals.config, user, 'verify');
    res.status(201).json({ user: input.publicUser(user) });
}

async function login(req, res) {
    const body = req.body ?? {};
    const email = input.email(body.email);
    const password = input.password(body.password, 1);
    const user = await User.findOne({ email }).select('+password +totpSecret');
    const matches = await bcrypt.compare(password, user?.password ?? dummyHash);
    if (!matches || !user || user.status !== 'active') input.fail(401, 'Invalid email or password');
    if (!req.app.locals.config.secret) input.fail(503, 'Sign-in is unavailable');
    if (user.twoFactorEnabled) await useCode(user, body.code, req.app.locals.config);
    await startSession(req, res, user, body.remember === true);
    res.json({ user: input.publicUser(user), demo: req.app.locals.config.demo });
}

async function logout(req, res) {
    await Session.deleteOne({ _id: req.session._id });
    res.clearCookie(cookie, cookieOptions(req.app.locals.config)).sendStatus(204);
}

async function requestLink(req, res, purpose) {
    const email = input.email(req.body?.email);
    const config = req.app.locals.config;
    if ((!config.smtp && !config.brevoKey) || !config.from) input.fail(503, 'Email delivery is unavailable');
    const user = await User.findOne({ email });
    if (user?.status === 'active' && (purpose === 'reset' || !user.verifiedAt)) {
        void sendLink(config, user, purpose).catch(() => console.error(JSON.stringify({ event: 'mail.link_failed', purpose })));
    }
    res.status(202).json({ message: 'If this account is eligible, an email will arrive shortly.' });
}

async function consumeLink(req, res, purpose) {
    const code = input.string(req.body?.code, 'Code', 43, 43);
    const hashedPassword = purpose === 'reset' ? await bcrypt.hash(input.password(req.body?.password), 12) : null;
    const token = await AccountToken.findOneAndDelete({
        hash: hashToken(code), purpose, expiresAt: { $gt: new Date() }
    });
    if (!token) input.fail(400, 'This link is invalid or expired');
    const user = await User.findOne({ _id: token.user, email: token.email, status: 'active' });
    if (!user || user.authVersion !== token.version) input.fail(400, 'This link is invalid or expired');
    if (hashedPassword) {
        user.password = hashedPassword;
        user.verifiedAt ??= new Date();
        user.authVersion += 1;
    } else {
        user.verifiedAt ??= new Date();
    }
    await user.save();
    await AuditEvent.create({ target: user._id, action: 'account.' + purpose });
    res.sendStatus(204);
}

async function changePassword(req, res) {
    const body = req.body ?? {};
    const user = await User.findById(req.user._id).select('+password');
    const password = input.password(body.password);
    if (!await bcrypt.compare(input.password(body.currentPassword, 1), user.password)) {
        input.fail(400, 'Current password is incorrect');
    }
    user.password = await bcrypt.hash(password, 12);
    user.authVersion += 1;
    await user.save();
    await AuditEvent.create({ actor: user._id, target: user._id, action: 'account.password_changed' });
    res.clearCookie(cookie, cookieOptions(req.app.locals.config)).sendStatus(204);
}

module.exports = { register, login, logout, requestLink, consumeLink, changePassword, sendLink };
