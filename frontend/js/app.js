// ── CONFIG ──────────────────────────────────────────────────────────────────
const API_BASE = window.API_BASE || 'http://localhost:5000/api';

// ── AUTH ─────────────────────────────────────────────────────────────────────
const Auth = {
  getToken:   () => localStorage.getItem('ef_token'),
  getUser:    () => JSON.parse(localStorage.getItem('ef_user') || 'null'),
  isLoggedIn: () => !!localStorage.getItem('ef_token'),
  isAdmin:    () => { const u = Auth.getUser(); return u?.role === 'admin'; },
  save(token, user) {
    localStorage.setItem('ef_token', token);
    localStorage.setItem('ef_user', JSON.stringify(user));
  },
  logout() {
    localStorage.removeItem('ef_token');
    localStorage.removeItem('ef_user');
    window.location.href = '/login.html';
  }
};

// ── API ──────────────────────────────────────────────────────────────────────
const API = {
  async req(method, path, body) {
    const opts = {
      method,
      headers: { 'Content-Type': 'application/json' }
    };
    const token = Auth.getToken();
    if (token) opts.headers['Authorization'] = `Bearer ${token}`;
    if (body)  opts.body = JSON.stringify(body);
    const res = await fetch(API_BASE + path, opts);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.message || 'Request failed');
    return data;
  },
  get:    (path)        => API.req('GET',    path),
  post:   (path, body)  => API.req('POST',   path, body),
  put:    (path, body)  => API.req('PUT',    path, body),
  delete: (path)        => API.req('DELETE', path),
  patch:  (path, body)  => API.req('PATCH',  path, body),
};

// ── TOAST ────────────────────────────────────────────────────────────────────
function toast(message, type = 'info', duration = 3500) {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    document.body.appendChild(container);
  }
  const icons = { success: '✓', error: '✕', info: 'ℹ' };
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span style="font-weight:600">${icons[type] || ''}</span><span>${message}</span>`;
  container.appendChild(el);
  setTimeout(() => {
    el.style.animation = 'fadeOut 0.3s ease forwards';
    setTimeout(() => el.remove(), 300);
  }, duration);
}

// ── MODAL ────────────────────────────────────────────────────────────────────
function openModal(id)  { document.getElementById(id)?.classList.add('open'); }
function closeModal(id) { document.getElementById(id)?.classList.remove('open'); }
document.addEventListener('click', e => {
  if (e.target.classList.contains('modal-overlay')) {
    e.target.classList.remove('open');
  }
});

// ── FORMAT HELPERS ───────────────────────────────────────────────────────────
function formatDate(d) {
  return new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}
function formatTime(d) {
  return new Date(d).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}
function formatDateTime(d) { return `${formatDate(d)} · ${formatTime(d)}`; }
function timeAgo(d) {
  const diff = Date.now() - new Date(d);
  const mins  = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days  = Math.floor(diff / 86400000);
  if (mins  < 1)  return 'just now';
  if (mins  < 60) return `${mins}m ago`;
  if (hours < 24) return `${hours}h ago`;
  return `${days}d ago`;
}

// ── NAV ACTIVE STATE ─────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  const cur = window.location.pathname.split('/').pop() || 'index.html';
  document.querySelectorAll('nav a').forEach(a => {
    const href = a.getAttribute('href')?.split('/').pop();
    if (href === cur) a.classList.add('active');
  });

  // Render nav user state
  const userEl = document.getElementById('nav-user');
  if (userEl) {
    if (Auth.isLoggedIn()) {
      const u = Auth.getUser();
      userEl.innerHTML = `
        <span style="font-size:0.8rem;color:var(--text2)">${u.name}</span>
        ${Auth.isAdmin() ? '<a href="pages/admin.html" class="btn btn-ghost btn-sm">Admin</a>' : ''}
        <button class="btn btn-ghost btn-sm" onclick="Auth.logout()">Sign out</button>`;
    } else {
      userEl.innerHTML = `
        <a href="login.html" class="btn btn-ghost btn-sm">Sign in</a>
        <a href="register.html" class="btn btn-primary btn-sm">Get started</a>`;
    }
  }

  // Notification count badge
  if (Auth.isLoggedIn()) updateNotifBadge();
});

async function updateNotifBadge() {
  try {
    const data = await API.get('/notifications/unread-count');
    const badge = document.getElementById('notif-badge');
    if (badge && data.count > 0) {
      badge.textContent = data.count;
      badge.style.display = 'inline-flex';
    }
  } catch {}
}
