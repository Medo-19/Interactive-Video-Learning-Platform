/* App shell: hash routing between the four views, the lesson library,
   the results screen, import, and the sound toggle.
   Routes:  #/  ·  #/watch/<id>  ·  #/results/<id>  ·  #/edit/<id>  ·  #/new */
(function (IVL) {
  'use strict';

  const { U, Store, Sound } = IVL;

  const views = {
    library: document.getElementById('view-library'),
    player: document.getElementById('view-player'),
    results: document.getElementById('view-results'),
    editor: document.getElementById('view-editor'),
  };

  let current = null;
  let suppressNext = false;

  function parseHash() {
    const h = location.hash.replace(/^#\/?/, '');
    const [view = '', id = ''] = h.split('/');
    return { view, id: decodeURIComponent(id), hash: location.hash || '#/' };
  }

  function viewFor(route) {
    switch (route.view) {
      case 'watch': return 'player';
      case 'results': return 'results';
      case 'edit':
      case 'new': return 'editor';
      default: return 'library';
    }
  }

  async function onRoute() {
    if (suppressNext) { suppressNext = false; return; }
    const next = parseHash();
    if (current && viewFor(current) === 'editor' && IVL.Editor.isDirty() && next.hash !== current.hash) {
      const leave = await U.confirm({ title: 'Leave without saving?', message: 'Your changes to this lesson have not been saved.', ok: 'Discard changes', danger: true });
      if (!leave) { suppressNext = true; location.hash = current.hash; return; }
      IVL.Editor.discard();
    }

    IVL.Learner.close();
    IVL.Editor.close();
    current = next;
    const name = viewFor(next);
    Object.entries(views).forEach(([key, node]) => { node.hidden = key !== name; });
    U.$$('[data-nav]').forEach((a) => {
      const active = (a.dataset.nav === 'library' && (name === 'library' || name === 'player' || name === 'results'))
        || (a.dataset.nav === 'editor' && next.view === 'new');
      a.classList.toggle('is-active', active);
      if (active) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
    window.scrollTo({ top: 0, behavior: 'auto' });
    stopConfetti();

    if (name === 'library') renderLibrary();
    else if (name === 'player') IVL.Learner.open(next.id);
    else if (name === 'results') renderResults(next.id);
    else IVL.Editor.open(next.view === 'edit' ? next.id : null);

    const titles = { library: 'Lessons', player: 'Watching', results: 'Results', editor: 'Lesson editor' };
    document.title = `${titles[name]} · Interactive Video Learning`;
  }

  /* ---------- Library ---------- */

  function lessonCard(l) {
    const r = Store.result(l.id);
    const id = encodeURIComponent(l.id);
    const thumb = U.sourceThumb(l.video);
    const n = l.questions.length;
    const d = l.duration || 0;
    const marks = d ? l.questions.map((q) => `<i style="left:${U.clamp((q.time / d) * 100, 2, 98)}%"></i>`).join('') : '';
    const title = U.esc(l.title || 'Untitled lesson');
    return `<article class="lesson">
      <a class="lesson-thumb" href="#/watch/${id}" aria-label="Start ${title}">
        ${thumb ? `<img src="${U.esc(thumb)}" alt="" loading="lazy">` : ''}
        <span class="lesson-play" aria-hidden="true">${U.icon.play}</span>
        <span class="lesson-badge">${n} checkpoint${n === 1 ? '' : 's'}${d ? ` · ${U.fmtTime(d)}` : ''}</span>
      </a>
      ${marks ? `<div class="lesson-line" aria-hidden="true">${marks}</div>` : ''}
      <div class="lesson-body">
        <h3><a href="#/watch/${id}">${title}</a></h3>
        ${l.description ? `<p class="lesson-desc">${U.esc(l.description)}</p>` : ''}
        ${l.credit ? `<p class="lesson-credit">${U.esc(l.credit)}</p>` : ''}
        <p class="lesson-score">${r
          ? `Best score <strong>${r.best.score}%</strong> · ${r.runs} run${r.runs === 1 ? '' : 's'} · <a href="#/results/${id}">Last results</a>`
          : '<span class="muted">Not started yet</span>'}</p>
        <div class="lesson-actions">
          <a class="btn primary sm" href="#/watch/${id}">${r ? 'Watch again' : 'Start lesson'}</a>
          <a class="btn sm" href="#/edit/${id}">Edit</a>
          <button type="button" class="icon-btn danger" data-del="${U.esc(l.id)}" aria-label="Delete ${title}" title="Delete lesson">${U.icon.trash}</button>
        </div>
      </div>
    </article>`;
  }

  function renderLibrary() {
    const lessons = Store.lessons();
    const grid = document.getElementById('lessonGrid');
    grid.innerHTML = lessons.length
      ? lessons.map(lessonCard).join('')
      : `<div class="empty" style="grid-column:1/-1">
          <p><strong>No lessons yet.</strong></p>
          <p class="muted">Create a lesson from any YouTube video, or import a lesson file someone shared with you.</p>
          <a class="btn primary" href="#/new">Create your first lesson</a>
        </div>`;
    const missing = Store.missingSamples().length > 0;
    document.getElementById('restoreBtn').hidden = !missing;
    const heroSample = document.getElementById('heroSample');
    heroSample.hidden = missing;
  }

  async function onLibraryClick(e) {
    const del = e.target.closest('[data-del]');
    if (!del) return;
    const lesson = Store.get(del.dataset.del);
    if (!lesson) return;
    const ok = await U.confirm({
      title: 'Delete this lesson?',
      message: `“${lesson.title}” and its saved scores will be removed from this browser.`,
      ok: 'Delete lesson',
      danger: true,
    });
    if (!ok) return;
    Store.remove(lesson.id);
    renderLibrary();
    U.toast('Lesson deleted.');
  }

  async function onImport(e) {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const data = JSON.parse(await U.readText(file));
      const added = Store.importLessons(data);
      renderLibrary();
      U.toast(added.length === 1 ? `Imported “${added[0].title}”.` : `Imported ${added.length} lessons.`, 'good');
    } catch (err) {
      U.toast(err instanceof SyntaxError ? 'That file isn’t a valid lesson file (JSON).' : err.message, 'bad');
    }
  }

  /* ---------- Results ---------- */

  function renderResults(id) {
    const lesson = Store.get(id);
    const record = Store.result(id);
    if (!lesson || !record) { location.hash = '#/'; return; }
    const run = record.last;

    document.getElementById('rTitle').textContent = lesson.title;
    document.getElementById('rScore').textContent = `${run.score}%`;
    document.getElementById('rRetry').href = `#/watch/${encodeURIComponent(lesson.id)}`;
    let msg;
    if (run.score === 100) msg = `All ${run.total} checkpoints right on the first try. You clearly followed this one.`;
    else if (run.score >= 80) msg = `${run.firstTry} of ${run.total} checkpoints right on the first try. Strong understanding; review the one${run.total - run.firstTry === 1 ? '' : 's'} below.`;
    else if (run.score >= 50) msg = `${run.firstTry} of ${run.total} checkpoints right on the first try. Good progress. The review below shows what to go over again.`;
    else msg = `${run.firstTry} of ${run.total} checkpoints right on the first try. This one is worth another watch. Start with the sections marked below.`;
    document.getElementById('rMsg').textContent = msg;

    const arc = document.getElementById('rArc');
    const C = 2 * Math.PI * 52;
    arc.style.transition = 'none';
    arc.style.strokeDasharray = `${C}`;
    arc.style.strokeDashoffset = `${C}`;
    arc.getBoundingClientRect(); // apply the start position before animating
    arc.style.transition = '';
    requestAnimationFrame(() => { arc.style.strokeDashoffset = `${C * (1 - run.score / 100)}`; });

    const stats = [
      ['Right first time', `${run.firstTry} / ${run.total}`],
      ['Answers given', run.answers],
      ['Sections replayed', run.replays],
      ['Time spent', U.fmtDuration(run.seconds)],
      ['Best score', `${record.best.score}%`],
    ];
    document.getElementById('rStats').innerHTML = stats.map(([k, v]) => `<div><dt>${k}</dt><dd class="tnum">${U.esc(v)}</dd></div>`).join('');

    const byId = Object.fromEntries(lesson.questions.map((q) => [q.id, q]));
    document.getElementById('rList').innerHTML = run.questions.map((res) => {
      const q = byId[res.id];
      if (!q) return '';
      const badge = res.firstTry ? 'First try' : `${res.attempts} tries`;
      const link = lesson.video && lesson.video.type === 'youtube'
        ? `<a class="rv-link" href="${U.esc(U.sourceLink(lesson.video, q.replayFrom))}" target="_blank" rel="noopener">Rewatch from ${U.fmtTime(q.replayFrom)} on YouTube ↗</a>`
        : '';
      return `<li class="rv ${res.firstTry ? 'is-done' : 'is-retry'}">
          <div class="rv-side"><span class="rv-time tnum">${U.fmtTime(q.time)}</span><span class="rv-badge">${badge}</span></div>
          <p class="rv-q">${U.esc(q.prompt)}</p>
          <p class="rv-a">Answer: <strong>${U.esc(q.options[q.answer])}</strong></p>
          ${q.explanation ? `<p class="rv-x">${U.esc(q.explanation)}</p>` : ''}
          ${res.firstTry ? '' : link}
        </li>`;
    }).join('');

    if (run.score >= 80 && Date.now() - run.finishedAt < 8000) confetti();
  }

  /* ---------- Confetti (results animation) ---------- */

  let confettiFrame = 0;
  function stopConfetti() {
    cancelAnimationFrame(confettiFrame);
    const c = document.getElementById('confetti');
    c.getContext('2d').clearRect(0, 0, c.width, c.height);
  }

  function confetti() {
    if (U.reducedMotion()) return;
    const canvas = document.getElementById('confetti');
    const ctx = canvas.getContext('2d');
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = window.innerWidth;
    const H = window.innerHeight;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const colours = ['#2446d8', '#e8521a', '#12804a', '#ffd166', '#8098ff', '#ffffff'];
    const bits = Array.from({ length: 140 }, () => ({
      x: W / 2 + (Math.random() - 0.5) * W * 0.3,
      y: H * 0.35,
      vx: (Math.random() - 0.5) * 14,
      vy: -Math.random() * 14 - 4,
      size: 6 + Math.random() * 6,
      rot: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 0.3,
      colour: colours[Math.floor(Math.random() * colours.length)],
    }));
    const startT = performance.now();
    const step = (now) => {
      const age = now - startT;
      ctx.clearRect(0, 0, W, H);
      bits.forEach((b) => {
        b.vy += 0.35;
        b.vx *= 0.99;
        b.x += b.vx;
        b.y += b.vy;
        b.rot += b.spin;
        ctx.save();
        ctx.globalAlpha = Math.max(0, 1 - age / 2800);
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.fillStyle = b.colour;
        ctx.fillRect(-b.size / 2, -b.size / 4, b.size, b.size / 2);
        ctx.restore();
      });
      if (age < 2800) confettiFrame = requestAnimationFrame(step);
      else ctx.clearRect(0, 0, W, H);
    };
    confettiFrame = requestAnimationFrame(step);
  }

  /* ---------- Sound toggle ---------- */

  function renderSoundBtn() {
    const btn = document.getElementById('soundToggle');
    btn.innerHTML = Sound.muted ? U.icon.soundOff : U.icon.soundOn;
    btn.setAttribute('aria-pressed', String(!Sound.muted));
    btn.setAttribute('aria-label', Sound.muted ? 'Sound effects off' : 'Sound effects on');
  }

  /* ---------- Start ---------- */

  function init() {
    IVL.Learner.init();
    IVL.Editor.init();

    Sound.muted = !!Store.setting('muted', false);
    renderSoundBtn();
    document.getElementById('soundToggle').addEventListener('click', () => {
      Sound.muted = !Sound.muted;
      Store.setSetting('muted', Sound.muted);
      renderSoundBtn();
      if (!Sound.muted) { Sound.unlock(); Sound.play('correct'); }
    });
    document.addEventListener('pointerdown', () => Sound.unlock(), { once: true });

    const grid = document.getElementById('lessonGrid');
    grid.addEventListener('click', onLibraryClick);
    grid.addEventListener('error', (e) => { if (e.target.tagName === 'IMG') e.target.remove(); }, true);
    document.getElementById('importFile').addEventListener('change', onImport);
    document.getElementById('restoreBtn').addEventListener('click', () => {
      const n = Store.restoreSamples();
      renderLibrary();
      if (n) U.toast('Sample lesson restored.', 'good');
    });

    window.addEventListener('hashchange', onRoute);
    window.addEventListener('beforeunload', (e) => {
      if (IVL.Editor.isDirty()) { e.preventDefault(); e.returnValue = ''; }
    });

    if (!Store.persistent) U.toast('This browser is blocking storage, so lessons will only last until you close the tab.');
    onRoute();
  }

  IVL.App = {
    /** Called by the editor after it rewrites the URL of a newly saved lesson. */
    syncRoute() { current = parseHash(); },
  };

  init();
})(window.IVL);
