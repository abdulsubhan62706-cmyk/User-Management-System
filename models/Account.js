const { Schema, model } = require('mongoose');

const session = new Schema({
    user: { type: Schema.Types.ObjectId, required: true, index: true },
    version: { type: Number, required: true },
    expiresAt: { type: Date, required: true, expires: 0 },
    browser: String
}, { timestamps: true });

const token = new Schema({
    user: { type: Schema.Types.ObjectId, required: true },
    hash: { type: String, required: true, unique: true },
    purpose: { type: String, enum: ['verify', 'reset'], required: true },
    email: { type: String, required: true },
    version: { type: Number, required: true },
    expiresAt: { type: Date, required: true, expires: 0 }
});

const event = new Schema({
    actor: Schema.Types.ObjectId,
    target: Schema.Types.ObjectId,
    action: { type: String, required: true }
}, { timestamps: true });

event.index({ createdAt: -1 });
event.index({ target: 1, createdAt: -1 });

const workspace = new Schema({
    _id: String,
    registrationEnabled: { type: Boolean, default: true }
}, { timestamps: true });

module.exports = {
    Settings: model('Settings', workspace),
    Session: model('Session', session),
    AccountToken: model('AccountToken', token),
    AuditEvent: model('AuditEvent', event)
};
