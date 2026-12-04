export async function api(path, options = {}) {
  const response = await fetch('/api/v1' + path, {
    credentials: 'same-origin',
    ...options,
    headers: { ...(options.body && { 'Content-Type': 'application/json' }), ...options.headers },
    body: options.body && JSON.stringify(options.body)
  })
  if (response.status === 204) return
  const payload = await response.json()
  if (!response.ok) {
    if (response.status === 401 && ['Session expired or invalid', 'Sign in to continue'].includes(payload.message)) {
      window.dispatchEvent(new Event('session-expired'))
    }
    throw Object.assign(new Error(payload.message), { status: response.status })
  }
  return payload
}

export const labels = { user: 'Regular user', admin: 'Admin', super_admin: 'Super admin' }
export const formatDate = value => value ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(value)) : '—'
export const eventName = value => value.replaceAll(/[._]/g, ' ')
