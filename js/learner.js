/* Learner mode: plays the lesson video, pauses at each checkpoint, shows the quiz,
   gives feedback, offers "replay this section", tracks progress and builds the result.

   Flow:  watch → pause at timestamp → answer → feedback → resume (or replay and retry)
   Learners can't skip past an unanswered checkpoint: if they seek beyond it, the
   video jumps back and the question appears. */
(function (IVL) {
  'use strict';

  const { U, Sound, Store } = IVL;

  const TICK_MS = 200;          // how often we check the video time
  const SKIP_TOLERANCE = 1.5;   // seconds past a checkpoint that still count as "reached it normally"
  const PRAISE = ['Correct!', 'Nice work!', 'Exactly right.', 'Spot on!', 'Well done!'];
  const LETTERS = 'ABCDEF';

  const el = {};
  let S = null; // the current session (null when the player view is closed)

  /* ---------- Opening & closing ---------- */

  async function open(lessonId) {
    close();
    const lesson = Store.get(lessonId);
    if (!lesson) {
      U.toast('That lesson could not be found.', 'bad');
      location.hash = '#/';
      return;
    }
    const token = {};
    const qs = [...lesson.questions].sort((a, b) => a.time - b.time);
    S = {
      token,
      lesson,
      qs,
      status: qs.map(() => ({ attempts: 0, wrong: [], done: false, firstTry: false, replays: 0 })),
      phase: 'loading', // loading | ready | watching | quiz | results | error
      active: -1,
      player: null,
      timer: null,
      duration: lesson.duration || 0,
      startedAt: 0,
      ended: false,
      seekGuard: null,
      nudged: false,
      lastT: 0,
      lastWall: 0,
    };

    el.pTitle.textContent = lesson.title;
    el.pDesc.textContent = lesson.description;
    el.pDesc.hidden = !lesson.description;
    el.pCredit.textContent = lesson.credit || '';
    el.pCredit.hidden = !lesson.credit;
    const link = U.sourceLink(lesson.video);
    el.pSource.hidden = !link;
    el.pSource.href = link || '#';
    el.pSource.textContent = lesson.video && lesson.video.type === 'youtube' ? 'Open on YouTube ↗' : 'Open the video file ↗';
    el.finishBtn.hidden = true;
    hideQuiz();
    setCover('loading');
    renderRoute();
    renderMarks();
    updateTrack(0);

    if (!lesson.video) { showError('This lesson has no video yet. Add a YouTube link in the editor.'); return; }
    if (!qs.length) U.toast('This lesson has no questions yet. Add some in the editor.');

    let player;
    try {
      player = await IVL.createPlayer(el.ytMount, lesson.video, {
        onState: (st) => { if (S && S.token === token) onState(st); },
        onError: (msg) => { if (S && S.token === token) showError(msg); },
      });
    } catch (err) {
      if (S && S.token === token) showError(IVL.playerLoadMessage(err));
      return;
    }
    if (!S || S.token !== token) { player.destroy(); return; } // learner left while loading
    S.player = player;
    syncDuration();
    S.phase = 'ready';
    setCover('ready');
    S.timer = setInterval(tick, TICK_MS);
  }

  function close() {
    if (!S) return;
    clearInterval(S.timer);
    if (S.player) S.player.destroy();
    hideQuiz();
    S = null;
  }

  function syncDuration() {
    const d = S.player ? S.player.duration() : 0;
    if (!d) return;
    S.duration = d;
    renderMarks();
    // Remember the real length so the library card can show it.
    if (Math.abs((S.lesson.duration || 0) - d) > 1) {
      const fresh = Store.get(S.lesson.id);
      if (fresh) { fresh.duration = Math.round(d); Store.save(fresh); }
    }
  }

  /* ---------- Cover (start button / loading / errors) ---------- */

  function setCover(mode) {
    const n = S.qs.length;
    el.cover.hidden = false;
    el.cover.classList.remove('is-error');
    el.startBtn.hidden = false;
    if (mode === 'loading') {
      el.startBtn.disabled = true;
      el.coverTitle.textContent = 'Loading video…';
      el.coverSub.textContent = '';
    } else {
      el.startBtn.disabled = false;
      el.coverTitle.textContent = 'Start lesson';
      el.coverSub.textContent = `${n} checkpoint${n === 1 ? '' : 's'}${S.duration ? ` · ${U.fmtTime(S.duration)}` : ''}. The video pauses at each one for a quick question.`;
    }
  }

  function showError(message) {
    if (!S) return;
    S.phase = 'error';
    clearInterval(S.timer);
    hideQuiz();
    el.cover.hidden = false;
    el.cover.classList.add('is-error');
    el.startBtn.hidden = true;
    el.coverTitle.textContent = 'This video can’t be played here';
    el.coverSub.textContent = message;
  }

  function start() {
    if (!S || !S.player || S.phase !== 'ready') return;
    Sound.unlock();
    el.cover.hidden = true;
    S.phase = 'watching';
    S.startedAt = S.startedAt || Date.now();
    S.player.play();
  }

  /* ---------- The clock: watch the video time and stop at checkpoints ---------- */

  function nextPending() {
    return S ? S.status.findIndex((s) => !s.done) : -1;
  }

  function tick() {
    if (!S || !S.player) return;
    const t = S.player.time();
    // Did the time jump further than normal playback could explain? Then the learner seeked.
    const now = Date.now();
    const expected = S.lastWall ? ((now - S.lastWall) / 1000) * S.player.rate() : 0;
    const jumped = S.lastWall ? t - S.lastT > expected + SKIP_TOLERANCE : false;
    S.lastT = t;
    S.lastWall = now;
    if (!S.duration) syncDuration();
    updateTrack(t);

    if (S.phase !== 'watching') return;

    // Mobile browsers sometimes block play() from our button: ask for a tap on the video.
    if (!S.nudged && S.player.state() === 'unstarted' && Date.now() - S.startedAt > 2500) {
      S.nudged = true;
      U.toast('Press play on the video to begin.');
    }

    // Right after we seek, the player can still report the old time for a moment.
    if (S.seekGuard) {
      if (Math.abs(t - S.seekGuard.t) < 1.5 || Date.now() > S.seekGuard.until) S.seekGuard = null;
      else return;
    }

    const i = nextPending();
    if (i === -1) return;
    const q = S.qs[i];
    if (t >= q.time - 0.05) {
      // If we are well past the checkpoint (a seek, or a throttled background tab), go back to it.
      const overshot = t > q.time + SKIP_TOLERANCE;
      S.player.pause();
      if (overshot) S.player.seek(q.time);
      showQuiz(i, { skipped: overshot && jumped });
    }
  }

  function onState(state) {
    if (!S) return;
    if (state === 'playing') {
      if (S.phase === 'quiz' || S.phase === 'results') { S.player.pause(); return; }
      if (S.phase === 'ready') { el.cover.hidden = true; S.phase = 'watching'; }
      S.startedAt = S.startedAt || Date.now();
      S.ended = false;
    }
    if (state === 'ended') {
      S.ended = true;
      if (S.phase === 'watching') {
        const i = nextPending();
        if (i !== -1) showQuiz(i, {}); else finish();
      }
    }
  }

  function seekTo(t) {
    if (!S || !S.player) return;
    S.seekGuard = { t, until: Date.now() + 1500 };
    S.player.seek(t);
  }

  /* ---------- Quiz overlay ---------- */

  function showQuiz(i, { skipped = false, quiet = false } = {}) {
    S.phase = 'quiz';
    S.active = i;
    const q = S.qs[i];
    const st = S.status[i];
    const n = S.qs.length;

    const options = q.options.map((text, k) => {
      const out = st.wrong.includes(k);
      const key = q.type === 'tf' ? (k === 0 ? 'T' : 'F') : LETTERS[k];
      return `<button type="button" class="opt${out ? ' is-wrong is-out' : ''}" data-k="${k}"${out ? ' disabled' : ''}>
          <span class="opt-key" aria-hidden="true">${key}</span><span class="opt-text">${U.esc(text)}</span>
        </button>`;
    }).join('');

    el.quizLayer.innerHTML = `
      <div class="quiz-card" role="dialog" aria-labelledby="qPrompt">
        <div class="quiz-top">
          <span class="pill accent">Checkpoint ${i + 1} of ${n}</span>
          <span class="quiz-at tnum">at ${U.fmtTime(q.time)}</span>
          ${st.attempts ? `<span class="pill">Attempt ${st.attempts + 1}</span>` : ''}
        </div>
        ${skipped ? '<p class="quiz-note">You skipped ahead. Answer this checkpoint to keep watching.</p>' : ''}
        <div class="quiz-q${q.image ? ' has-img' : ''}">
          <h2 id="qPrompt" class="quiz-prompt">${U.esc(q.prompt)}</h2>
          ${q.image ? `<figure class="quiz-fig"><img src="${U.esc(q.image)}" alt="${U.esc(q.imageAlt)}"></figure>` : ''}
        </div>
        <div class="opts ${q.type}" role="group" aria-label="Answer choices. Keys ${q.type === 'tf' ? 'T and F' : `1 to ${q.options.length}`} also work.">${options}</div>
        <div class="fb" id="qFeedback" aria-live="polite"></div>
      </div>`;
    el.quizLayer.hidden = false;
    el.quizLayer.classList.toggle('no-anim', quiet);
    requestAnimationFrame(() => el.quizLayer.classList.add('is-on'));
    if (!quiet) Sound.play('checkpoint');

    renderRoute();
    renderMarks();
    const first = U.$('.opt:not([disabled])', el.quizLayer);
    if (first) first.focus({ preventScroll: true });
    if (isStacked()) el.quizLayer.scrollIntoView({ behavior: U.scrollBehavior(), block: 'nearest' });
  }

  function hideQuiz() {
    el.quizLayer.classList.remove('is-on', 'no-anim');
    el.quizLayer.hidden = true;
    el.quizLayer.innerHTML = '';
    if (S) S.active = -1;
  }

  /** On narrow screens the quiz sits under the video instead of on top of it. */
  function isStacked() {
    return getComputedStyle(el.quizLayer).position === 'static';
  }

  function answer(k) {
    const i = S.active;
    const q = S.qs[i];
    const st = S.status[i];
    const buttons = U.$$('.opt', el.quizLayer);
    const chosen = buttons[k];
    if (!chosen || chosen.disabled) return;

    st.attempts += 1;
    buttons.forEach((b) => { b.disabled = true; });
    const fb = U.$('#qFeedback', el.quizLayer);

    if (k === q.answer) {
      st.done = true;
      st.firstTry = st.attempts === 1;
      chosen.classList.add('is-right');
      buttons.forEach((b) => { if (b !== chosen && !b.classList.contains('is-out')) b.classList.add('is-dim'); });
      Sound.play('correct');
      const last = nextPending() === -1;
      const label = last && S.ended ? 'See my results' : 'Continue video';
      fb.className = 'fb good';
      fb.innerHTML = `
        <div class="fb-icon" aria-hidden="true">${U.icon.check}</div>
        <div class="fb-body">
          <p class="fb-title">${PRAISE[i % PRAISE.length]}${st.firstTry ? '' : ` <span class="muted">(${st.attempts} tries)</span>`}</p>
          ${q.explanation ? `<p>${U.esc(q.explanation)}</p>` : ''}
          <div class="fb-actions"><button type="button" class="btn primary" data-act="continue">${label} ${U.icon.play}</button></div>
        </div>`;
      U.$('[data-act="continue"]', fb).focus({ preventScroll: true });
    } else {
      st.wrong.push(k);
      chosen.classList.add('is-wrong');
      Sound.play('wrong');
      const left = q.options.length - st.wrong.length;
      fb.className = 'fb bad';
      fb.innerHTML = `
        <div class="fb-icon" aria-hidden="true">${U.icon.x}</div>
        <div class="fb-body">
          <p class="fb-title">Not quite.</p>
          <p>${U.esc(q.hint || 'Have another look at this part of the video, then try again.')}</p>
          <div class="fb-actions">
            <button type="button" class="btn primary" data-act="replay">${U.icon.replay} Replay from ${U.fmtTime(q.replayFrom)}</button>
            ${left > 0 ? '<button type="button" class="btn" data-act="retry">Try again now</button>' : ''}
          </div>
        </div>`;
      U.$('[data-act="replay"]', fb).focus({ preventScroll: true });
    }

    renderRoute();
    renderMarks();
    fb.scrollIntoView({ behavior: U.scrollBehavior(), block: 'nearest' });
  }

  function retry() {
    showQuiz(S.active, { quiet: true });
  }

  function replay() {
    const i = S.active;
    const q = S.qs[i];
    S.status[i].replays += 1;
    hideQuiz();
    S.phase = 'watching';
    S.ended = false;
    seekTo(q.replayFrom);
    S.player.play();
    U.toast(`Replaying from ${U.fmtTime(q.replayFrom)}. The question comes back at ${U.fmtTime(q.time)}.`);
    renderRoute();
    renderMarks();
  }

  function resume() {
    hideQuiz();
    S.phase = 'watching';
    if (S.ended || S.player.state() === 'ended') {
      const i = nextPending();
      if (i !== -1) showQuiz(i, {}); else finish();
      return;
    }
    S.player.play();
    renderRoute();
    renderMarks();
  }

  /* ---------- Progress: checkpoint route + timeline markers ---------- */

  function renderRoute() {
    if (!S) return;
    const next = nextPending();
    el.routeList.innerHTML = S.qs.map((q, i) => {
      const st = S.status[i];
      let cls = 'is-pending';
      let label = `Coming up at ${U.fmtTime(q.time)}`;
      if (st.done) {
        cls = st.firstTry ? 'is-done' : 'is-retry';
        label = st.firstTry ? 'Correct on the first try · rewatch' : `Correct after ${st.attempts} tries · rewatch`;
      } else if (i === next) {
        cls = 'is-next';
        label = S.active === i ? 'Answering now' : (st.attempts ? `${st.attempts} wrong so far` : 'Next checkpoint');
      }
      const dot = st.done ? U.icon.check : '';
      return `<li class="stop ${cls}">
          <span class="stop-dot" aria-hidden="true">${dot}</span>
          <button type="button" class="stop-btn" data-i="${i}"${st.done ? '' : ' disabled'}>
            <span class="stop-time tnum">${U.fmtTime(q.time)}</span>
            <span class="stop-text">${st.done ? U.esc(q.prompt) : `Checkpoint ${i + 1}`}</span>
            <span class="stop-label">${label}</span>
          </button>
        </li>`;
    }).join('') || '<li class="muted small">This lesson has no checkpoints yet.</li>';

    const done = S.status.filter((s) => s.done).length;
    const total = S.qs.length;
    el.cpCount.textContent = total ? `${done} of ${total} checkpoints complete` : '';
    el.finishBtn.hidden = !(total && done === total);
  }

  function lengthForTrack() {
    if (S.duration) return S.duration;
    return S.qs.length ? S.qs[S.qs.length - 1].time + 15 : 60;
  }

  function renderMarks() {
    if (!S) return;
    const d = lengthForTrack();
    const next = nextPending();
    el.trackMarks.innerHTML = S.qs.map((q, i) => {
      const st = S.status[i];
      let cls = '';
      if (st.done) cls = st.firstTry ? 'is-done' : 'is-retry';
      else if (i === next) cls = 'is-next';
      return `<span class="mark ${cls}" style="left:${U.clamp((q.time / d) * 100, 0, 100)}%" title="Checkpoint ${i + 1} at ${U.fmtTime(q.time)}"></span>`;
    }).join('');
    el.tDur.textContent = U.fmtTime(d);
  }

  function updateTrack(t) {
    if (!S) return;
    el.trackFill.style.width = `${U.clamp((t / lengthForTrack()) * 100, 0, 100)}%`;
    el.tNow.textContent = U.fmtTime(t);
  }

  function onTrackClick(e) {
    if (!S || !S.player || S.phase !== 'watching' || !S.duration) return;
    const r = el.track.getBoundingClientRect();
    const target = U.clamp((e.clientX - r.left) / r.width, 0, 1) * S.duration;
    const i = nextPending();
    const limit = i === -1 ? S.duration : S.qs[i].time;
    if (target > limit) {
      U.toast('Answer the next checkpoint before skipping ahead.');
      seekTo(Math.max(0, limit - 1));
    } else {
      seekTo(target);
    }
  }

  function onRouteClick(e) {
    const btn = e.target.closest('.stop-btn');
    if (!btn || btn.disabled || !S || !S.player) return;
    if (S.phase !== 'watching' && S.phase !== 'ready') return;
    const q = S.qs[Number(btn.dataset.i)];
    if (S.phase === 'ready') { el.cover.hidden = true; S.phase = 'watching'; }
    seekTo(q.replayFrom);
    S.player.play();
    U.toast(`Rewatching from ${U.fmtTime(q.replayFrom)}.`);
  }

  /* ---------- Finishing ---------- */

  function finish() {
    if (!S || S.phase === 'results') return;
    S.phase = 'results';
    clearInterval(S.timer);
    if (S.player && S.player.state() === 'playing') S.player.pause();
    const total = S.qs.length;
    const firstTry = S.status.filter((s) => s.firstTry).length;
    const run = {
      score: total ? Math.round((firstTry / total) * 100) : 100,
      firstTry,
      total,
      answers: S.status.reduce((sum, s) => sum + s.attempts, 0),
      replays: S.status.reduce((sum, s) => sum + s.replays, 0),
      seconds: S.startedAt ? Math.round((Date.now() - S.startedAt) / 1000) : 0,
      finishedAt: Date.now(),
      questions: S.qs.map((q, i) => ({
        id: q.id,
        attempts: S.status[i].attempts,
        firstTry: S.status[i].firstTry,
        replays: S.status[i].replays,
      })),
    };
    Store.saveResult(S.lesson.id, run);
    Sound.play('finish');
    location.hash = `#/results/${encodeURIComponent(S.lesson.id)}`;
  }

  /* ---------- Events ---------- */

  function onQuizClick(e) {
    if (!S || S.phase !== 'quiz') return;
    const opt = e.target.closest('.opt');
    if (opt) { answer(Number(opt.dataset.k)); return; }
    const act = e.target.closest('[data-act]');
    if (!act) return;
    if (act.dataset.act === 'continue') resume();
    else if (act.dataset.act === 'replay') replay();
    else if (act.dataset.act === 'retry') retry();
  }

  function onKey(e) {
    if (!S || S.phase !== 'quiz' || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest && e.target.closest('input, textarea, select')) return;
    const q = S.qs[S.active];
    if (!q) return;
    const key = e.key.toLowerCase();
    let k = -1;
    if (/^[1-6]$/.test(key)) k = Number(key) - 1;
    else if (q.type === 'tf' && (key === 't' || key === 'f')) k = key === 't' ? 0 : 1;
    else if (q.type === 'mcq' && /^[a-f]$/.test(key)) k = key.charCodeAt(0) - 97;
    if (k < 0 || k >= q.options.length) return;
    const btn = U.$(`.opt[data-k="${k}"]`, el.quizLayer);
    if (btn && !btn.disabled) { e.preventDefault(); answer(k); }
  }

  function init() {
    ['pTitle', 'ytMount', 'cover', 'startBtn', 'coverTitle', 'coverSub', 'quizLayer', 'track', 'trackFill',
      'trackMarks', 'tNow', 'tDur', 'cpCount', 'routeList', 'finishBtn', 'pDesc', 'pCredit', 'pSource']
      .forEach((id) => { el[id] = document.getElementById(id); });
    el.startBtn.addEventListener('click', start);
    el.quizLayer.addEventListener('click', onQuizClick);
    el.track.addEventListener('click', onTrackClick);
    el.routeList.addEventListener('click', onRouteClick);
    el.finishBtn.addEventListener('click', finish);
    document.addEventListener('keydown', onKey);
  }

  IVL.Learner = { init, open, close };
})(window.IVL);
