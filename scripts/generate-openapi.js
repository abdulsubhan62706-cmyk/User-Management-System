const fs = require('node:fs');
const ref = name => ({ $ref: '#/components/schemas/' + name });
const string = { type: 'string' };
const body = (properties, required = Object.keys(properties)) => ({
    required: true, content: { 'application/json': { schema: { type: 'object', properties, required } } }
});
const parameter = (name, schema = string, location = 'query') => ({
    name, in: location, ...(location === 'path' && { required: true }), schema
});
const sid = parameter('id', { type: 'string', pattern: '^[a-fA-F0-9]{24}$' }, 'path');
const filters = ['search', 'status', 'role', 'from', 'to', 'sort', 'order'].map(name => parameter(name));
const routes = {
    '/health': { get: ['Database readiness and service status', 200, 'public'] },
    '/v1/session': { get: ['Return the current browser account or null', 200, 'public'] },
    '/v1/info': { get: ['Public demo availability', 200, 'public'] },
    '/v1/auth/register': { post: ['Register a regular user', 201, 'public', body({ name: string, email: string, password: string })] },
    '/v1/auth/login': { post: ['Create a session and set an HttpOnly cookie', 200, 'public', body({ email: string, password: string, remember: { type: 'boolean' }, code: string }, ['email', 'password'])] },
    '/v1/auth/logout': { post: ['Revoke current session', 204, 'member'] },
    '/v1/auth/demo': { post: ['Create a session in the isolated read-only deployment', 200, 'public'] },
    '/v1/auth/forgot': { post: ['Request a password reset email', 202, 'public', body({ email: string })] },
    '/v1/auth/resend': { post: ['Request an email verification link', 202, 'public', body({ email: string })] },
    '/v1/auth/reset': { post: ['Reset password and invalidate existing sessions', 204, 'public', body({ code: string, password: string })] },
    '/v1/auth/verify': { post: ['Verify email using a single-use code', 204, 'public', body({ code: string })] },
    '/v1/auth/password': { post: ['Change password and revoke existing sessions', 204, 'member', body({ currentPassword: string, password: string })] },
    '/v1/me': {
        get: ['Read own profile', 200, 'member'],
        patch: ['Update display name', 200, 'member', body({ name: string })]
    },
    '/v1/me/avatar': { get: ['Read own WebP photo', 200, 'member'], put: ['Upload a base64 JPEG or PNG, up to 64 KiB', 204, 'member', body({ data: string })] },
    '/v1/me/sessions': { get: ['List active sessions for the current account', 200, 'member'] },
    '/v1/me/sessions/{id}': { delete: ['Revoke one owned session', 204, 'member', null, [sid]] },
    '/v1/me/activity': { get: ['Read recent events for your account', 200, 'member'] },
    '/v1/me/notifications': { get: ['Read account notifications and read timestamp', 200, 'member'] },
    '/v1/me/notifications/read': { post: ['Mark current account notifications as read', 204, 'member'] },
    '/v1/me/two-factor/setup': { post: ['Generate a temporary TOTP setup key', 200, 'member', body({ password: string })] },
    '/v1/me/two-factor/enable': { post: ['Enable TOTP, return recovery codes and invalidate sessions', 200, 'member', body({ code: string })] },
    '/v1/me/two-factor/disable': { post: ['Disable TOTP and invalidate sessions', 204, 'member', body({ code: string, password: string })] },
    '/v1/users': {
        get: ['List users with server-side filtering and pagination', 200, 'staff', null, [...filters, parameter('page', { type: 'integer' }), parameter('limit', { type: 'integer' })]],
        post: ['Invite a regular user by email', 201, 'staff', body({ name: string, email: string })]
    },
    '/v1/users/{id}': {
        get: ['Read a user and recent activity', 200, 'staff', null, [sid]],
        patch: ['Edit a manageable account or change status', 200, 'staff',
            body({ name: string, email: string, role: { enum: ['user', 'admin'] }, action: { enum: ['active', 'inactive', 'suspended', 'delete', 'restore'] } }, []), [sid]],
        delete: ['Soft-delete a manageable account', 204, 'staff', null, [sid]]
    },
    '/v1/users/bulk': { post: ['Apply an account action with per-user results', 200, 'staff', body({
        ids: { type: 'array', maxItems: 50, items: string }, action: { enum: ['active', 'inactive', 'suspended', 'delete', 'restore'] }
    })] },
    '/v1/users/export': { get: ['Download a filtered CSV of up to 10,000 users', 200, 'staff', null, filters] },
    '/v1/users/import': { post: ['Validate and invite up to 50 CSV rows', 200, 'staff',
        body({ rows: { type: 'array', maxItems: 50, items: { type: 'object', required: ['name', 'email'], properties: { name: string, email: string } } } })] },
    '/v1/settings': { get: ['Read workspace settings as a super administrator', 200, 'staff'], patch: ['Open or close public registration as a super administrator', 200, 'staff', body({ registrationEnabled: { type: 'boolean' } })] },
    '/v1/dashboard/report': { get: ['Download filtered aggregate analytics as JSON', 200, 'staff', null, [parameter('from'), parameter('to')]] },
    '/v1/dashboard': { get: ['Read aggregate analytics and recent activity', 200, 'staff', null, [parameter('from'), parameter('to')]] },
    '/v1/audit': { get: ['List recent audit events', 200, 'staff'] }
};

const error = description => ({ description, content: { 'application/json': { schema: ref('Error') } } });
const paths = Object.fromEntries(Object.entries(routes).map(([path, methods]) => [path,
    Object.fromEntries(Object.entries(methods).map(([method, [summary, status, access, requestBody, parameters]]) => [method, {
        summary, description: { staff: 'Requires a verified administrator. Management actions are scoped by target role.', member: 'Requires an active authenticated session.', public: 'Public endpoint.' }[access],
        security: access === 'public' ? [] : [{ session: [] }, { bearer: [] }],
        ...(requestBody && { requestBody }), ...(parameters && { parameters }),
        responses: { [status]: { description: 'Successful response' },
            ...(access !== 'public' && { 401: error('Session required'), 403: error('Access denied') }),
            ...(method !== 'get' && { 400: error('Invalid request'), 409: error('Conflict') }),
            429: error('Rate limited'), 503: error('Service unavailable') }
    }]))
]));

fs.writeFileSync('openapi.json', JSON.stringify({
    openapi: '3.1.0', info: { title: 'Access Console API', version: '1.0.0' }, servers: [{ url: '/api' }],
    paths, components: {
        securitySchemes: {
            session: { type: 'apiKey', in: 'cookie', name: 'ums_session' },
            bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' }
        },
        schemas: { Error: { type: 'object', required: ['message'], properties: { message: string } } }
    }
}, null, 2) + '\n');
