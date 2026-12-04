import React, { lazy, Suspense, useEffect, useState } from 'react'
import { Activity, Download, Plus, Search, Shield, Upload, UserCheck, UserMinus, Users } from 'lucide-react'
const Trend = lazy(() => import('./Trend'))
import { api, eventName, formatDate, labels } from './api'
import { Modal } from './Modal'

function useData(path) {
  const [state, setState] = useState({})
  useEffect(() => {
    let current = true
    api(path).then(data => { if (current) setState({ path, data }) })
      .catch(error => { if (current) setState({ path, error: error.message }) })
    return () => { current = false }
  }, [path])
  return state.path === path ? state : {}
}

function Loading({ error }) {
  return error ? <div className="error" role="alert">{error}</div> : <div className="skeleton" aria-label="Loading"/>
}

function Empty({ children }) { return <div className="empty">{children}</div> }
function Title({ title, children }) { return <div className="page-title"><h1>{title}</h1>{children}</div> }
function Badge({ status }) { return <span className={'badge ' + status}>{status}</span> }

function Events({ events }) {
  return events.length ? <ul className="events">{events.map(event => <li key={event._id}><Activity size={16}/><span>{eventName(event.action)}</span><time dateTime={event.createdAt}>{formatDate(event.createdAt)}</time></li>)}</ul> : <Empty>No activity recorded.</Empty>
}

export function Dashboard({ demo, onUsers }) {
  const [range, setRange] = useState('')
  const { data, error } = useData('/dashboard' + range)
  useEffect(() => { document.title = 'Overview · Access Console' }, [])
  return <div className="page"><Title title="Overview">
    <form className="date-range" aria-label="Dashboard date range" onSubmit={event => {
      event.preventDefault()
      const values = new URLSearchParams(new FormData(event.currentTarget))
      for (const [key, value] of [...values]) if (!value) values.delete(key)
      setRange(values.size ? '?' + values : '')
    }}><label>From <input name="from" type="date"/></label><label>To <input name="to" type="date"/></label><button>Apply</button></form>
  </Title>
  <div className="tools"><button onClick={onUsers}><Users size={17}/> Open directory</button>{!demo && <a className="button" href={'/api/v1/dashboard/report' + range}><Download size={17}/> Download report</a>}</div>
  {!data ? <Loading error={error}/> : <>
    <div className="metrics">
      {[
        ['Total users', data.total, Users, 'indigo'], ['Active', data.statuses.active, UserCheck, 'green'],
        ['Inactive', data.statuses.inactive, UserMinus, 'amber'], ['Suspended', data.statuses.suspended, Shield, 'rose']
      ].map(([label, value, Icon, color]) => <section className="panel metric" key={label}><span className={'metric-icon ' + color}><Icon size={20}/></span><span>{label}</span><strong>{value.toLocaleString()}</strong></section>)}
    </div>
    <section className="panel period"><span><strong>{data.newUsers}</strong> new registrations</span><span>{data.growth === null ? 'No prior-period baseline' : new Intl.NumberFormat(undefined, { maximumFractionDigits: 1, signDisplay: 'exceptZero' }).format(data.growth) + '% vs prior period'}</span><Badge status="Operational"/></section>
    <div className="two"><Suspense fallback={<Loading/>}><Trend title="Registrations" points={data.registrations} color="#5b5ce8"/><Trend title="Sign-in activity" points={data.activity} color="#14a28b" bars/></Suspense></div>
    <div className="two"><section className="panel"><h2>Recent registrations</h2>{data.recent.length ? <ul className="events">{data.recent.map(person => <li key={person._id}><span className="avatar">{person.name.slice(0, 2).toUpperCase()}</span><strong>{person.name}</strong><time>{formatDate(person.createdAt)}</time></li>)}</ul> : <Empty>No recent registrations.</Empty>}</section>
    <section className="panel"><h2>Role distribution</h2>{Object.entries(data.roles).map(([role, count]) => <div key={role} className="role-row"><span>{labels[role]}</span><progress aria-label={labels[role]} value={count} max={data.total || 1}/><strong>{count}</strong></div>)}</section></div>
    <section className="panel"><h2>Recent activity</h2><Events events={data.events}/></section>
  </>}</div>
}

function parseCsv(csv) {
  const records = []
  let row = []
  let field = ''
  let quoted = false
  let closed = false
  const text = csv.replace(/^\uFEFF/, '')
  for (let index = 0; index < text.length; index++) {
    const char = text[index]
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++ }
      else if (char === '"') { quoted = false; closed = true }
      else field += char
    } else if (char === ',' || char === '\r' || char === '\n') {
      row.push(field)
      field = ''
      closed = false
      if (char !== ',') {
        if (char === '\r' && text[index + 1] === '\n') index++
        if (row.some(Boolean)) records.push(row)
        row = []
      }
    } else if (char === '"' && !field && !closed) quoted = true
    else if (closed || char === '"') throw new Error('Invalid CSV quoting')
    else field += char
  }
  if (quoted) throw new Error('Unclosed quoted CSV value')
  if (field || row.length) records.push([...row, field])
  const headers = records.shift()?.map(value => value.trim().toLowerCase())
  if (headers?.join(',') !== 'name,email' || !records.length || records.length > 50 || records.some(record => record.length !== 2)) {
    throw new Error('CSV must contain name,email and 1–50 data rows.')
  }
  return records.map(([name, email]) => ({ name, email }))
}

export function Directory({ user, initial, notify }) {
  const [filters, setFilters] = useState({ search: initial, status: '', role: '', from: '', to: '', sort: 'createdAt', order: 'desc' })
  const [page, setPage] = useState(1)
  const [version, setVersion] = useState(0)
  const [selected, setSelected] = useState([])
  const [dialog, setDialog] = useState(null)
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  const [result, setResult] = useState(null)
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value))
  const { data, error } = useData('/users?' + query + '&page=' + page + '&v=' + version)
  useEffect(() => { setFilters(previous => ({ ...previous, search: initial })); setPage(1); setSelected([]) }, [initial])
  function filter(key, value) { setFilters({ ...filters, [key]: value }); setPage(1); setSelected([]) }
  function open(next) { setFailure(''); setResult(null); setDialog(next) }
  async function save(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setFailure('')
    try {
      let payload
      if (dialog.kind === 'invite') payload = await api('/users', { method: 'POST', body: values })
      if (dialog.kind === 'edit') payload = await api('/users/' + dialog.person._id, { method: 'PATCH', body: values })
      if (dialog.kind === 'bulk') payload = await api('/users/bulk', { method: 'POST', body: { ids: selected, action: values.action } })
      if (dialog.kind === 'import') {
        if (!values.file?.size || values.file.size > 128000) throw new Error('Choose a CSV file under 128 KB.')
        payload = await api('/users/import', { method: 'POST', body: { rows: parseCsv(await values.file.text()) } })
      }
      setVersion(number => number + 1)
      setSelected([])
      if (payload?.results?.some(item => !item.ok)) setResult(payload.results)
      else { setDialog(null); notify(dialog.kind === 'invite' ? 'User invited' : 'Changes saved') }
    } catch (error) { setFailure(error.message) }
    finally { setBusy(false) }
  }
  const users = data?.users ?? []
  return <div className="page"><Title title="Users">{!user.demo && <div className="tools">
    <a className="button" href={'/api/v1/users/export?' + query}><Download size={17}/> Export</a>
    <button onClick={() => open({ kind: 'import' })}><Upload size={17}/> Import</button>
    <button className="primary" onClick={() => open({ kind: 'invite' })}><Plus size={18}/> Invite user</button>
  </div>}</Title>
  <section className="panel directory">
    <div className="filters">
      <label className="filter-search"><Search size={17}/><input aria-label="Search names and emails" value={filters.search} onChange={e => filter('search', e.target.value)} placeholder="Search name or email"/></label>
      <select aria-label="Status" value={filters.status} onChange={e => filter('status', e.target.value)}><option value="">All statuses</option>{['active','inactive','suspended','deleted'].map(status => <option key={status}>{status}</option>)}</select>
      <select aria-label="Role" value={filters.role} onChange={e => filter('role', e.target.value)}><option value="">All roles</option>{Object.entries(labels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}</select>
      <label>From <input type="date" value={filters.from} onChange={e => filter('from', e.target.value)}/></label>
      <label>To <input type="date" value={filters.to} onChange={e => filter('to', e.target.value)}/></label>
      <select aria-label="Sort field" value={filters.sort} onChange={e => filter('sort', e.target.value)}><option value="createdAt">Registration date</option><option value="name">Name</option><option value="email">Email</option><option value="lastActiveAt">Last active</option></select>
      <select aria-label="Sort direction" value={filters.order} onChange={e => filter('order', e.target.value)}><option value="desc">Descending</option><option value="asc">Ascending</option></select>
    </div>
    {!user.demo && selected.length > 0 && <div className="bulk"><span>{selected.length} selected</span><button onClick={() => open({ kind: 'bulk' })}>Bulk actions</button></div>}
    {!data ? <Loading error={error}/> : users.length ? <div className="table-wrap"><table><thead><tr><th>{!user.demo && <input aria-label="Select all users on this page" type="checkbox" checked={users.every(person => selected.includes(person._id))} onChange={e => setSelected(e.target.checked ? users.map(person => person._id) : [])}/>}</th><th>Name</th><th>Role</th><th>Status</th><th>Registered</th><th>Last active</th></tr></thead>
    <tbody>{users.map(person => <tr key={person._id}><td>{!user.demo && <input type="checkbox" aria-label={'Select ' + person.name} checked={selected.includes(person._id)} onChange={e => setSelected(e.target.checked ? [...selected, person._id] : selected.filter(id => id !== person._id))}/>}</td>
      <td><button className="plain person" onClick={() => open({ kind: 'detail', person })}><span className="avatar">{person.name.slice(0, 2).toUpperCase()}</span><span><strong>{person.name}</strong><small>{person.email}</small></span></button></td><td>{labels[person.role]}</td><td><Badge status={person.status}/></td><td>{formatDate(person.createdAt)}</td><td>{formatDate(person.lastActiveAt)}</td></tr>)}</tbody></table></div> : <Empty>No users match these filters.</Empty>}
    {data && <footer className="pagination"><span>{data.total} users</span><button disabled={page <= 1} onClick={() => { setPage(page - 1); setSelected([]) }}>Previous</button><span>Page {page}</span><button disabled={page * data.limit >= data.total} onClick={() => { setPage(page + 1); setSelected([]) }}>Next</button></footer>}
  </section>
  {dialog && <Modal title={{ detail: 'User details', edit: 'Edit user', invite: 'Invite a user', import: 'Import CSV', bulk: 'Confirm bulk action' }[dialog.kind]} onClose={() => !busy && setDialog(null)}>
    {dialog.kind === 'detail' ? <Details person={dialog.person} onEdit={!user.demo && user._id !== dialog.person._id && dialog.person.role !== 'super_admin' && (user.role === 'super_admin' || dialog.person.role === 'user') ? () => open({ kind: 'edit', person: dialog.person }) : undefined}/> :
    result ? <ul className="events">{result.map((item, index) => <li key={item.id ?? item.row}>Entry {item.row ?? index + 1} · {item.ok ? 'Saved' : item.message}</li>)}</ul> :
    <form className="stack" onSubmit={save}>
      {['edit','invite'].includes(dialog.kind) && <label>Name<input name="name" defaultValue={dialog.person?.name} required maxLength={120}/></label>}
      {['invite','edit'].includes(dialog.kind) && <label>Email<input type="email" name="email" defaultValue={dialog.person?.email} required/></label>}
      {dialog.kind === 'edit' && user.role === 'super_admin' && <label>Role<select name="role" defaultValue={dialog.person.role}><option value="user">Regular user</option><option value="admin">Admin</option></select></label>}
      {['edit','bulk'].includes(dialog.kind) && <label>Account action<select name="action" required={dialog.kind === 'bulk'}><option value="">Choose an action</option>{(dialog.person?.status === 'deleted' ? ['restore'] : ['active','inactive','suspended','delete', ...(dialog.kind === 'bulk' ? ['restore'] : [])]).map(action => <option key={action}>{action}</option>)}</select><small>Changing status or role ends the account’s existing sessions. Deletion is reversible.</small></label>}
      {dialog.kind === 'import' && <label>CSV file<input type="file" name="file" accept=".csv,text/csv" required/><small>Use name,email headers and up to 50 records.</small></label>}
      {failure && <div className="error" role="alert">{failure}</div>}
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : dialog.kind === 'bulk' ? 'Apply to selected users' : 'Confirm'}</button>
    </form>}
  </Modal>}
  </div>
}

function Details({ person, onEdit }) {
  const { data, error } = useData('/users/' + person._id)
  if (!data) return <Loading error={error}/>
  return <div className="stack"><div><strong>{data.user.name}</strong><p>{data.user.email}</p></div><div className="tools"><Badge status={data.user.status}/><span>{labels[data.user.role]}</span></div>
    <h3>Account activity</h3><Events events={data.events}/>{onEdit && <button className="primary" onClick={onEdit}>Edit account</button>}</div>
}

export function Audit() {
  const { data, error } = useData('/audit')
  return <div className="page"><Title title="Audit log"/><section className="panel">{data ? <Events events={data.events}/> : <Loading error={error}/>}</section></div>
}

export function Account({ user, onUser, notify }) {
  const [version, setVersion] = useState(0)
  const [revoke, setRevoke] = useState(null)
  const [avatar, setAvatar] = useState(null)
  const [failure, setFailure] = useState('')
  const { data: sessions } = useData('/me/sessions?v=' + version)
  const { data: history, error } = useData('/me/activity?v=' + version)
  async function run(work) { setFailure(''); try { await work() } catch (error) { setFailure(error.message) } }
  function submit(event, work) { event.preventDefault(); const values = Object.fromEntries(new FormData(event.currentTarget)); run(() => work(values)) }
  return <div className="page"><Title title="My account"/>
    {failure && <div className="error" role="alert">{failure}</div>}
    <div className="two">
      <section className="panel"><h2>Profile</h2>
        <form className="stack" onSubmit={event => submit(event, async body => { onUser((await api('/me', { method: 'PATCH', body })).user); notify('Profile saved') })}>
          <label>Name<input name="name" defaultValue={user.name} required maxLength={120}/></label>
          <label>Email<input value={user.email} readOnly/></label>
          <button className="primary">Save profile</button>
        </form>
        {!user.verifiedAt && <button className="plain resend" onClick={() => run(async () => notify((await api('/auth/resend', { method: 'POST', body: { email: user.email } })).message))}>Resend verification email</button>}
        <form className="stack upload" onSubmit={event => submit(event, async ({ picture }) => {
          if (!picture?.size || picture.size > 64 * 1024) throw new Error('Choose a PNG or JPEG under 64 KB.')
          const bytes = new Uint8Array(await picture.arrayBuffer())
          const data = btoa(Array.from(bytes, value => String.fromCharCode(value)).join(''))
          await api('/me/avatar', { method: 'PUT', body: { data } })
          setAvatar(Date.now()); notify('Profile photo saved')
        })}><label>Profile photo<input name="picture" type="file" accept="image/jpeg,image/png" required/></label><button>Upload photo</button></form>
        {(user.hasAvatar || avatar) && <img className="profile-photo" key={avatar} src={'/api/v1/me/avatar?v=' + (avatar ?? 0)} alt="" onError={event => { event.currentTarget.hidden = true }}/>}
      </section>
      <section className="panel"><h2>Change password</h2>
        <form className="stack" onSubmit={event => submit(event, async body => { await api('/auth/password', { method: 'POST', body }); onUser(null); notify('Password changed. Sign in again.') })}>
          <label>Current password<input name="currentPassword" type="password" autoComplete="current-password" required/></label>
          <label>New password<input name="password" type="password" autoComplete="new-password" minLength={12} required/></label>
          <button className="primary">Change password</button>
        </form>
      </section>
    </div>
    <TwoFactor user={user} onUser={onUser} notify={notify}/>
    <section className="panel"><h2>Sessions</h2>{sessions ? <ul className="events">{sessions.sessions.map(session => <li key={session._id}><span>{session._id === sessions.current ? 'Current session' : 'Session'} · {formatDate(session.createdAt)}<small className="session-agent">{session.browser}</small></span><button onClick={() => setRevoke(session)}>Revoke</button></li>)}</ul> : <Loading/>}</section>
    <section className="panel"><h2>Account activity</h2>{history ? <Events events={history.events}/> : <Loading error={error}/>}</section>
    {revoke && <Modal title="Revoke this session?" onClose={() => setRevoke(null)}><button className="primary" onClick={() => run(async () => {
      await api('/me/sessions/' + revoke._id, { method: 'DELETE' })
      if (revoke._id === sessions.current) onUser(null)
      setRevoke(null); setVersion(version + 1); notify('Session revoked')
    })}>Revoke session</button></Modal>}
  </div>
}


function TwoFactor({ user, onUser, notify }) {
  const [secret, setSecret] = useState('')
  const [codes, setCodes] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      const action = user.twoFactorEnabled ? 'disable' : secret ? 'enable' : 'setup'
      const body = Object.fromEntries(new FormData(event.currentTarget))
      const result = await api('/me/two-factor/' + action, { method: 'POST', body })
      if (result?.secret) setSecret(result.secret)
      else if (result?.recoveryCodes) setCodes(result.recoveryCodes)
      else { onUser(null); notify('Two-factor authentication updated. Sign in again.') }
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  if (codes) return <section className="panel stack"><h2>Save your recovery codes</h2>
    <p>Store these codes securely. You can use each one once if you lose your authenticator.</p>
    <ul>{codes.map(code => <li key={code}><code>{code}</code></li>)}</ul>
    <button className="primary" onClick={() => { onUser(null); notify('Two-factor authentication enabled. Sign in again.') }}>Done</button>
  </section>
  return <section className="panel"><h2>Two-factor authentication</h2>
    <form className="stack" onSubmit={submit}>
      <p>{user.twoFactorEnabled ? 'Two-factor authentication is enabled.' : 'Add a verification code from an authenticator app at sign-in.'}</p>
      {secret ? <p>Add the account manually in your authenticator app using this setup key. <code>{secret}</code></p> :
        <label>Current password<input name="password" type="password" autoComplete="current-password" required/></label>}
      {(secret || user.twoFactorEnabled) && <label>{secret ? 'Authentication code' : 'Authenticator or recovery code'}<input name="code" autoComplete="one-time-code" pattern={secret ? '[0-9]{6}' : '([0-9]{6}|[a-fA-F0-9]{16})'} required/></label>}
      {error && <div className="error" role="alert">{error}</div>}
      <button disabled={busy}>{user.twoFactorEnabled ? 'Disable two-factor authentication' : secret ? 'Confirm and enable' : 'Begin setup'}</button>
    </form>
  </section>
}





export function WorkspaceSettings({ notify }) {
  const { data, error } = useData('/settings')
  const [busy, setBusy] = useState(false)
  const [failure, setFailure] = useState('')
  return <div className="page"><Title title="Workspace settings"/><section className="panel"><h2>Account registration</h2>
    {!data ? <Loading error={error}/> : <form className="stack" onSubmit={async event => {
      event.preventDefault()
      const registrationEnabled = new FormData(event.currentTarget).get('enabled') === 'on'
      setBusy(true)
      setFailure('')
      try { await api('/settings', { method: 'PATCH', body: { registrationEnabled } }); notify('Settings saved') }
      catch (error) { setFailure(error.message) }
      finally { setBusy(false) }
    }}><label className="check"><input type="checkbox" defaultChecked={data.registrationEnabled} name="enabled"/> Allow new users to register</label>
      {failure && <div role="alert" className="error">{failure}</div>}<button className="primary" disabled={busy}>Save settings</button></form>}
  </section></div>
}
