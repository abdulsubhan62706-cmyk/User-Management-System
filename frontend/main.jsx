import React, { useEffect, useState } from 'react'
import { Activity, Bell, ChevronLeft, ChevronRight, CircleHelp, Command, LayoutDashboard, LogOut, Menu, Moon, Search, Settings as SettingsIcon, Shield, Sun, UserRound, Users, X } from 'lucide-react'
import { createRoot } from 'react-dom/client'
import { api, eventName, formatDate } from './api'
import { Dashboard, Directory, Account, Audit, WorkspaceSettings } from './pages'
import { Modal } from './Modal'
import './style.css'

const views = [
  ['overview', 'Overview', LayoutDashboard],
  ['users', 'Users', Users],
  ['audit', 'Audit log', Activity],
  ['account', 'My account', UserRound],
  ['settings', 'Settings', SettingsIcon]
]

function Auth({ onUser, notify }) {
  const [link] = useState(() => new URLSearchParams(location.hash.slice(1)))
  const [info, setInfo] = useState({ registrationEnabled: true })
  const { demo, registrationEnabled } = info
  useEffect(() => { api('/info').then(setInfo).catch(() => {}) }, [])
  const [mode, setMode] = useState(() => link.has('reset') ? 'reset' : link.has('verify') ? 'verify' : 'login')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const descriptions = {
    login: ['Welcome back', 'Sign in to manage your workspace.'],
    register: ['Create an account', 'Set up your profile and verify your email.'],
    forgot: ['Recover your account', 'We’ll email you a secure reset link.'],
    reset: ['Choose a new password', 'Use at least 12 characters.'],
    verify: ['Verify your email', 'Confirm your address to finish setup.']
  }
  const [title, description] = descriptions[mode]
  function change(next) {
    setError('')
    setMode(next)
    if (location.hash) history.replaceState(null, '', location.pathname)
  }
  async function submit(event) {
    event.preventDefault()
    const values = Object.fromEntries(new FormData(event.currentTarget))
    setBusy(true)
    setError('')
    try {
      const body = mode === 'verify' || mode === 'reset' ?
        { code: link.get(mode), password: values.password } : { ...values, remember: values.remember === 'on' }
      const result = await api('/auth/' + mode, { method: 'POST', body })
      if (mode === 'login') onUser({ ...result.user, demo: result.demo })
      else {
        notify(mode === 'forgot' ? result.message : mode === 'register' ? 'Account created. Check your inbox for verification.' : 'Account updated. You can sign in.')
        change('login')
      }
    } catch (failure) { setError(failure.message) }
    finally { setBusy(false) }
  }
  return <main className="auth">
    <div className="auth-art"><Brand/><div><Shield size={52}/><h1>Access management</h1><p>Manage accounts, review activity, and control workspace access.</p></div><small>Identity &amp; administration</small></div>
    <div className="auth-panel"><div className="auth-inner"><h1>{title}</h1><p>{description}</p>
      <form key={mode} onSubmit={submit} className="stack">
        {mode === 'register' && <label>Full name<input name="name" autoComplete="name" required maxLength={120}/></label>}
        {['login', 'register', 'forgot'].includes(mode) && <label>Email address<input name="email" type="email" autoComplete="email" required/></label>}
        {['login', 'register', 'reset'].includes(mode) && <label>Password<input name="password" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} minLength={mode === 'login' ? 1 : 12} required/></label>}
        {mode === 'login' && <label>Authenticator or recovery code (if enabled)<input name="code" autoComplete="one-time-code" pattern="([0-9]{6}|[a-fA-F0-9]{16})"/></label>}
        {mode === 'login' && <div className="form-row"><label className="check"><input name="remember" type="checkbox"/> Remember me</label><button type="button" className="plain" onClick={() => change('forgot')}>Forgot password?</button></div>}
        {error && <div className="error" role="alert">{error}</div>}
        <button className="primary" disabled={busy}>{busy ? 'Working…' : { login: 'Sign in', register: 'Create account', forgot: 'Send reset link', reset: 'Reset password', verify: 'Verify email' }[mode]}</button>
      </form>
      {demo && <button className="button auth-switch" onClick={async () => {
        setError('')
        try { const result = await api('/auth/demo', { method: 'POST', body: {} }); onUser({ ...result.user, demo: true }) }
        catch (error) { setError(error.message) }
      }}>Explore read-only demo</button>}
      {registrationEnabled && <button className="plain auth-switch" onClick={() => change(mode === 'login' ? 'register' : 'login')}>{mode === 'login' ? 'Create an account' : 'Back to sign in'}</button>}
    </div></div>
  </main>
}

function Brand() {
  return <div className="brand"><span><Shield size={19}/></span><strong>Access Console</strong></div>
}

function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(!/^#(verify|reset)=/.test(location.hash))
  const [loadingError, setLoadingError] = useState('')
  const [view, setView] = useState('overview')
  const [theme, setTheme] = useState(() => localStorage.getItem('theme') || 'light')
  const [collapsed, setCollapsed] = useState(false)
  const [menu, setMenu] = useState(false)
  const [palette, setPalette] = useState(false)
  const [query, setQuery] = useState('')
  const [search, setSearch] = useState('')
  const [toast, setToast] = useState('')
  const isStaff = user?.verifiedAt && user.role !== 'user'
  const active = isStaff ? view : 'account'
  const options = views.filter(([key]) => key === 'account' || (isStaff && (key !== 'settings' || user.role === 'super_admin')))
  useEffect(() => {
    if (!/^#(verify|reset)=/.test(location.hash)) {
      api('/session').then(result => setUser(result.user ? { ...result.user, demo: result.demo } : null)).catch(error => {
        if (error.status !== 401) setLoadingError(error.message)
      }).finally(() => setLoading(false))
    }
  }, [])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('theme', theme)
  }, [theme])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4500)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    function key(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && user) {
        event.preventDefault()
        setPalette(open => !open)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [user])
  function navigate(next) { setView(next); setMenu(false); setPalette(false) }
  async function logout() {
    try { await api('/auth/logout', { method: 'POST' }); setUser(null) }
    catch (error) { if (error.status === 401) setUser(null); else setToast(error.message) }
  }
  return <>
    {loading ? <main className="loading">Loading your workspace…</main> : !user ?
      <>{loadingError && <div className="connection" role="status">{loadingError}</div>}<Auth onUser={value => { setUser(value); setLoadingError('') }} notify={setToast}/></> :
      <div className={'shell ' + (collapsed ? 'collapsed' : '')}>
        <aside className={menu ? 'sidebar open' : 'sidebar'}>
          <Brand/>
          <nav aria-label="Workspace">
            {options.map(([key, label, Icon]) => <button key={key} title={label} aria-label={label} aria-current={active === key ? 'page' : undefined} onClick={() => navigate(key)}><Icon size={18}/><span>{label}</span></button>)}
          </nav>
          <button className="sidebar-end" onClick={logout} title="Sign out" aria-label="Sign out"><LogOut size={18}/><span>Sign out</span></button>
        </aside>
        {menu && <button className="scrim" aria-label="Close navigation" onClick={() => setMenu(false)}/>}
        <div className="workspace">
          <header className="topbar"><div className="top-start">
            <button className="icon desktop" aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} onClick={() => setCollapsed(!collapsed)}>{collapsed ? <ChevronRight size={18}/> : <ChevronLeft size={18}/>}</button>
            <button className="icon mobile" aria-label="Open navigation" onClick={() => setMenu(!menu)}><Menu size={20}/></button>
            <span>{views.find(([key]) => key === active)?.[1]}</span>
          </div><div className="tools">
            <button className="search" aria-label="Search workspace" onClick={() => { setQuery(''); setPalette(true) }}><Search size={16}/><span>Search workspace</span><kbd><Command size={12}/> K</kbd></button>
            <NotificationButton user={user}/><button className="icon" aria-label="Toggle color theme" onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={18}/> : <Sun size={18}/>}</button>
            <button className="avatar" aria-label="My account" onClick={() => navigate('account')}>{user.name.slice(0, 2).toUpperCase()}</button>
          </div></header>
          <main className="content" id="main">
            {active === 'overview' && <Dashboard onUsers={() => navigate('users')}/>}
            {active === 'settings' && user.role === 'super_admin' && <WorkspaceSettings notify={setToast}/>}
            {active === 'users' && <Directory user={user} initial={search} notify={setToast}/>}
            {active === 'audit' && <Audit/>}
            {active === 'account' && user.demo && <section className="page"><h1>Demo account</h1><p>This workspace contains synthetic data. Account changes are disabled.</p></section>}
            {active === 'account' && !user.demo && <Account user={user} onUser={setUser} notify={setToast}/>}
          </main>
        </div>
      </div>}
    {palette && <Modal title="Search workspace" onClose={() => setPalette(false)}>
      <form className="stack" onSubmit={event => { event.preventDefault(); if (isStaff) { setSearch(query); navigate('users') } }}>
        <label>Find a page or user<input autoFocus value={query} onChange={event => setQuery(event.target.value)}/></label>
        {options.filter(([, label]) => label.toLowerCase().includes(query.toLowerCase())).map(([key, label]) => <button type="button" key={key} onClick={() => navigate(key)}>{label}</button>)}
        {isStaff && <button className="primary" type="submit">Search users</button>}
      </form>
    </Modal>}
    {toast && <div className="toast" role="status"><CircleHelp size={18}/>{toast}<button className="icon" aria-label="Dismiss notification" onClick={() => setToast('')}><X size={16}/></button></div>}
  </>
}

createRoot(document.getElementById('root')).render(<App/>)




function NotificationButton({ user }) {
  const [panel, setPanel] = useState(null)
  async function show() {
    setPanel({})
    try { setPanel(await api('/me/notifications')) }
    catch (error) { setPanel({ error: error.message }) }
  }
  async function markRead() {
    try { await api('/me/notifications/read', { method: 'POST' }); await show() }
    catch (error) { setPanel(previous => ({ ...previous, error: error.message })) }
  }
  return <>
    <button className="icon" aria-label="Notifications" onClick={show}><Bell size={18}/></button>
    {panel && <Modal title="Notifications" onClose={() => setPanel(null)}>
      {panel.error && <div className="error" role="alert">{panel.error}</div>}
      {panel.events ? panel.events.length ? <ul className="events">
        {panel.events.map(event => <li key={event._id}><span>{eventName(event.action)}</span>{(!panel.readAt || event.createdAt > panel.readAt) && <small>New</small>}<time>{formatDate(event.createdAt)}</time></li>)}
      </ul> : <p>No notifications yet.</p> : !panel.error && <p>Loading notifications…</p>}
      {!!panel.events?.length && !user.demo && <button onClick={markRead}>Mark all as read</button>}
    </Modal>}
  </>
}
