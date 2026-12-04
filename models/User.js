const mongoose = require('mongoose');
const { Schema } = mongoose;

const roles = ['super_admin', 'admin', 'user'];
const statuses = ['active', 'inactive', 'suspended', 'deleted'];
const userSchema = new Schema({
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, select: false },
    role: { type: String, enum: roles, default: 'user' },
    status: { type: String, enum: statuses, default: 'active' },
    previousStatus: { type: String, enum: statuses },
    verifiedAt: Date,
    lastActiveAt: Date,
    notificationsReadAt: Date,
    authVersion: { type: Number, default: 0 },
    avatar: { type: Buffer, select: false },
    hasAvatar: { type: Boolean, default: false },
    totpSecret: { type: String, select: false },
    totpPending: { type: String, select: false },
    totpPendingUntil: { type: Date, select: false },
    lastTotpStep: { type: Number, select: false },
    recoveryHashes: { type: [String], select: false, default: undefined },
    twoFactorEnabled: { type: Boolean, default: false }
}, { timestamps: true, optimisticConcurrency: true });

userSchema.index({ createdAt: -1 });
userSchema.index({ status: 1, role: 1, createdAt: -1 });

module.exports = mongoose.model('User', userSchema);
module.exports.roles = roles;
module.exports.statuses = statuses;
