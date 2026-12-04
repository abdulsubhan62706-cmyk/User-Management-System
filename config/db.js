const mongoose = require('mongoose');

mongoose.set('bufferCommands', false);
mongoose.set('autoCreate', false);
mongoose.set('autoIndex', false);

async function connectDB(uri) {
    try {
        await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
        const User = require('../models/User');
        const { Session, AccountToken, AuditEvent } = require('../models/Account');
        await Promise.all([User, Session, AccountToken, AuditEvent].map(model => model.createIndexes()));
        return mongoose.connection;
    } catch (error) {
        await mongoose.disconnect();
        throw error;
    }
}

module.exports = connectDB;
