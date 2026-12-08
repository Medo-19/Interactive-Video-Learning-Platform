/* Shared helpers: DOM shortcuts, escaping, time formatting, video-link parsing,
   dialogs, toasts, file reading and icons. Everything hangs off window.IVL. */
window.IVL = window.IVL || {};

(function (IVL) {
  'use strict';

  const U = {};

  U.$ = (sel, root = document) => root.querySelector(sel);
  U.$$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const ESC = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  /** Escape any value before it goes into an HTML string. */
  U.esc = (value) => String(value ?? '').replace(/[&<>"']/g, (c) => ESC[c]);

  U.clone = (obj) => JSON.parse(JSON.stringify(obj));
  U.uid = (prefix = 'id') => `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  U.clamp = (n, min, max) => Math.min(max, Math.max(min, n));
  U.reducedMotion = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  U.scrollBehavior = () => (U.reducedMotion() ? 'auto' : 'smooth');

  /** 83 -> "1:23", 3725 -> "1:02:05" */
  U.fmtTime = (seconds) => {
    const total = Math.max(0, Math.round(Number(seconds) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = String(total % 60).padStart(2, '0');
    return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
  };

  /** "1:23" -> 83, "83" -> 83, "1:02:05" -> 3725. Returns NaN when unreadable. */
  U.parseTime = (input) => {
    if (typeof input === 'number') return Number.isFinite(input) ? input : NaN;
    const str = String(input ?? '').trim();
    if (!str) return NaN;
    const parts = str.split(':');
    if (parts.length > 3 || parts.some((p) => !/^\d+(\.\d+)?$/.test(p))) return NaN;
    return parts.reduce((acc, p) => acc * 60 + parseFloat(p), 0);
  };

  U.fmtDuration = (seconds) => {
    const s = Math.max(0, Math.round(seconds || 0));
    if (s < 60) return `${s} s`;
    const m = Math.floor(s / 60);
    return `${m} min ${String(s % 60).padStart(2, '0')} s`;
  };

  /**
   * Turn whatever the creator pasted into a video source.
   * Accepts YouTube watch / youtu.be / embed / shorts / live links, a bare 11-character
   * video ID, or a direct link to a video file (.mp4, .webm …).
   * Returns { type: 'youtube', id } | { type: 'file', url } | null
   */
  U.parseVideoSource = (input) => {
    const raw = String(input ?? '').trim();
    if (!raw) return null;
    const isId = (v) => /^[\w-]{11}$/.test(v || '');
    if (isId(raw)) return { type: 'youtube', id: raw };
    let url;
    try { url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`); } catch (e) { return null; }
    const host = url.hostname.replace(/^(www|m|music)\./, '');
    if (host === 'youtu.be') {
      const id = url.pathname.split('/')[1];
      return isId(id) ? { type: 'youtube', id } : null;
    }
    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const v = url.searchParams.get('v');
      if (isId(v)) return { type: 'youtube', id: v };
      const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([\w-]{11})/);
      return m ? { type: 'youtube', id: m[1] } : null;
    }
    if (/\.(mp4|webm|ogv|ogg|m4v|mov)$/i.test(url.pathname)) return { type: 'file', url: url.href };
    return null;
  };

  /** Public link to the video, optionally starting at a time. */
  U.sourceLink = (src, seconds) => {
    if (!src) return '';
    if (src.type === 'youtube') return `https://www.youtube.com/watch?v=${src.id}${seconds ? `&t=${Math.floor(seconds)}s` : ''}`;
    return src.url || '';
  };
  U.sourceThumb = (src) => (src && src.type === 'youtube' ? `https://i.ytimg.com/vi/${src.id}/hqdefault.jpg` : '');

  /* ---------- Toast ---------- */
  let toastTimer = null;
  U.toast = (message, kind = 'info') => {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = message;
    el.dataset.kind = kind;
    el.classList.add('is-on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('is-on'), 3600);
  };

  /* ---------- Confirm dialog (built into the page, no window.confirm) ---------- */
  U.confirm = ({ title, message = '', ok = 'OK', danger = false }) => new Promise((resolve) => {
    const dlg = document.getElementById('dlg');
    if (!dlg || typeof dlg.showModal !== 'function') { resolve(window.confirm(`${title}\n\n${message}`)); return; }
    U.$('#dlgTitle', dlg).textContent = title;
    U.$('#dlgMsg', dlg).textContent = message;
    const okBtn = U.$('#dlgOk', dlg);
    okBtn.textContent = ok;
    okBtn.classList.toggle('danger', danger);
    dlg.returnValue = 'cancel';
    dlg.addEventListener('close', () => resolve(dlg.returnValue === 'ok'), { once: true });
    dlg.showModal();
    U.$('[value="cancel"]', dlg).focus();
  });

  /* ---------- Files ---------- */
  U.download = (filename, text, type = 'application/json') => {
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };
  U.slug = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60) || 'lesson';

  const readAs = (file, method) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error('The file could not be read.'));
    r[method](file);
  });
  U.readText = (file) => readAs(file, 'readAsText');
  U.readDataURL = (file) => readAs(file, 'readAsDataURL');

  /**
   * Read an image the creator uploaded and shrink it so lessons stay small enough
   * for browser storage. GIF (animations) and SVG are kept as they are.
   */
  U.imageToDataURL = async (file, maxSide = 1000) => {
    if (!file || !/^image\//.test(file.type)) throw new Error('Please choose an image file (PNG, JPG, GIF, WebP or SVG).');
    if (file.type === 'image/gif' || file.type === 'image/svg+xml') {
      if (file.size > 1.5 * 1024 * 1024) throw new Error('That image is over 1.5 MB. Please choose a smaller one.');
      return U.readDataURL(file);
    }
    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise((resolve, reject) => {
        const i = new Image();
        i.onload = () => resolve(i);
        i.onerror = () => reject(new Error('That image could not be read.'));
        i.src = objectUrl;
      });
      const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
      const ctx = canvas.getContext('2d');
      const draw = (background) => {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (background) { ctx.fillStyle = background; ctx.fillRect(0, 0, canvas.width, canvas.height); }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      };
      const keepsAlpha = file.type === 'image/png' || file.type === 'image/webp';
      draw(keepsAlpha ? null : '#fff');
      let data = canvas.toDataURL(keepsAlpha ? 'image/png' : 'image/jpeg', 0.86);
      if (keepsAlpha && data.length > 700000) { draw('#fff'); data = canvas.toDataURL('image/jpeg', 0.86); }
      return data;
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  };

  /* ---------- Icons (inline SVG, inherit currentColor) ---------- */
  const svg = (body, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;
  U.icon = {
    play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
    check: svg('<path d="M5 12.5l4.5 4.5L19 7.5"/>', 'stroke-width="3"'),
    x: svg('<path d="M6 6l12 12M18 6L6 18"/>', 'stroke-width="2.6"'),
    replay: svg('<path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1"/><path d="M3.5 4v4.5H8"/>'),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'),
    image: svg('<rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-9 9"/>'),
    soundOn: svg('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 8.5a5 5 0 0 1 0 7M19 6a8.5 8.5 0 0 1 0 12"/>'),
    soundOff: svg('<path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M17 9l5 6M22 9l-5 6"/>'),
  };

  IVL.U = U;
})(window.IVL);
