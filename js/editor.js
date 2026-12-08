/* Creator mode: a video creator or administrator enters the video link, the
   checkpoint timestamps, the questions, the correct answers and the feedback.
   A preview player lets them pause at the right moment and drop a question there. */
(function (IVL) {
  'use strict';

  const { U, Store } = IVL;
  const LETTERS = 'ABCDEF';
  const el = {};
  let E = null; // editor state: { lesson, isNew, dirty, showErrors, player, timer, previewToken, stopAt }

  /* ---------- Opening & closing ---------- */

  function open(id) {
    close();
    let lesson;
    const isNew = !id;
    if (isNew) {
      lesson = Store.normalizeLesson({ title: '', questions: [] });
    } else {
      lesson = Store.get(id);
      if (!lesson) { U.toast('That lesson could not be found.', 'bad'); location.hash = '#/'; return; }
    }
    E = { lesson, isNew, dirty: false, showErrors: false, player: null, timer: null, previewToken: null, stopAt: null };

    el.eHeading.textContent = isNew ? 'Create a lesson' : 'Edit lesson';
    el.eTitle.value = lesson.title;
    el.eDesc.value = lesson.description;
    el.eUrl.value = lesson.video ? U.sourceLink(lesson.video) : '';
    setUrlHint('');
    setDirty(false);
    renderQuestions();
    if (lesson.video) loadPreview(); else resetPreview('Load a video to place questions on its timeline.');
    if (isNew) setTimeout(() => el.eTitle.focus(), 50);
  }

  function close() {
    if (!E) return;
    destroyPreview();
    E = null;
  }

  function isDirty() { return !!(E && E.dirty); }
  function discard() { if (E) E.dirty = false; }

  function setDirty(on) {
    if (!E) return;
    E.dirty = on;
    el.eDirty.hidden = !on;
  }

  /* ---------- Preview player ---------- */

  function destroyPreview() {
    if (!E) return;
    clearInterval(E.timer);
    E.timer = null;
    if (E.player) E.player.destroy();
    E.player = null;
    E.previewToken = null;
  }

  function resetPreview(message) {
    destroyPreview();
    el.edMount.innerHTML = '';
    el.edEmpty.hidden = false;
    el.edEmpty.textContent = message;
    el.eAddAt.disabled = true;
    el.edNow.textContent = '0:00';
    el.edFill.style.width = '0%';
    setPlayerButtons(false);
    renderMarks();
  }

  async function loadPreview() {
    destroyPreview();
    const token = {};
    E.previewToken = token;
    el.edEmpty.hidden = false;
    el.edEmpty.textContent = 'Loading video…';
    el.eAddAt.disabled = true;
    let player;
    try {
      player = await IVL.createPlayer(el.edMount, E.lesson.video, {
        onError: (msg) => { if (E && E.previewToken === token) { el.edEmpty.hidden = false; el.edEmpty.textContent = msg; setUrlHint(msg, 'bad'); } },
      });
    } catch (err) {
      if (!E || E.previewToken !== token) return;
      const msg = IVL.playerLoadMessage(err);
      el.edEmpty.textContent = `${msg} You can still type checkpoint times by hand.`;
      setUrlHint(msg, 'bad');
      return;
    }
    if (!E || E.previewToken !== token) { player.destroy(); return; }
    E.player = player;
    el.edEmpty.hidden = true;
    el.eAddAt.disabled = false;
    setPlayerButtons(true);
    const d = player.duration();
    if (d) E.lesson.duration = Math.round(d);
    setUrlHint(d ? `Video loaded · ${U.fmtTime(d)} long.` : 'Video loaded.', 'good');
    renderMarks();
    if (E.showErrors) refreshErrors();
    E.timer = setInterval(tickPreview, 250);
  }

  function tickPreview() {
    if (!E || !E.player) return;
    const t = E.player.time();
    if (!E.lesson.duration) {
      const d = E.player.duration();
      if (d) { E.lesson.duration = Math.round(d); renderMarks(); }
    }
    if (E.stopAt != null && t >= E.stopAt) { E.player.pause(); E.stopAt = null; }
    el.edNow.textContent = U.fmtTime(t);
    el.edFill.style.width = `${U.clamp((t / trackLength()) * 100, 0, 100)}%`;
  }

  function trackLength() {
    if (!E) return 60;
    if (E.lesson.duration) return E.lesson.duration;
    const last = E.lesson.questions.reduce((m, q) => Math.max(m, q.time), 0);
    return Math.max(60, last + 15);
  }

  function setPlayerButtons(on) {
    U.$$('[data-act="time-now"], [data-act="replay-now"], [data-act="preview"]', el.qList).forEach((b) => { b.disabled = !on; });
  }

  function setUrlHint(message, kind) {
    el.eUrlHint.textContent = message || 'Paste a watch, share (youtu.be) or embed link. A direct .mp4 link also works.';
    el.eUrlHint.className = `hint${kind ? ` is-${kind}` : ''}`;
  }

  function loadUrl() {
    const src = U.parseVideoSource(el.eUrl.value);
    if (!el.eUrl.value.trim()) { setUrlHint('Paste a YouTube link first.', 'bad'); return; }
    if (!src) { setUrlHint('That doesn’t look like a YouTube link or a direct video file link.', 'bad'); return; }
    const same = E.lesson.video && JSON.stringify(E.lesson.video) === JSON.stringify(src);
    if (same && (E.player || E.previewToken)) return; // already loaded or loading
    if (!same) { E.lesson.video = src; E.lesson.duration = 0; setDirty(true); }
    el.eUrl.value = U.sourceLink(src);
    loadPreview();
  }

  /* ---------- Rendering questions ---------- */

  function renderMarks() {
    if (!E) return;
    const d = trackLength();
    el.edMarks.innerHTML = E.lesson.questions.map((q, i) =>
      `<span class="mark" data-qid="${U.esc(q.id)}" style="left:${U.clamp((q.time / d) * 100, 0, 100)}%" title="Question ${i + 1} at ${U.fmtTime(q.time)}"></span>`).join('');
  }

  function answersHTML(q) {
    const name = `ans-${q.id}`;
    if (q.type === 'tf') {
      return `<div class="tf-row">${['True', 'False'].map((label, k) => `
        <label class="tf-choice"><input type="radio" name="${name}" data-f="answer" value="${k}"${q.answer === k ? ' checked' : ''}> ${label} is correct</label>`).join('')}</div>`;
    }
    const rows = q.options.map((o, k) => `
      <div class="ans-row${q.answer === k ? ' is-correct' : ''}">
        <input type="radio" name="${name}" data-f="answer" value="${k}"${q.answer === k ? ' checked' : ''} aria-label="Option ${LETTERS[k]} is the correct answer">
        <span class="opt-key" aria-hidden="true">${LETTERS[k]}</span>
        <input type="text" data-f="option" data-k="${k}" value="${U.esc(o)}" placeholder="Option ${LETTERS[k]}" maxlength="160" aria-label="Option ${LETTERS[k]}">
        <button type="button" class="icon-btn" data-act="del-opt" data-k="${k}"${q.options.length <= 2 ? ' disabled' : ''} aria-label="Remove option ${LETTERS[k]}" title="Remove option">${U.icon.x}</button>
      </div>`).join('');
    const add = q.options.length < Store.MAX_OPTIONS ? '<button type="button" class="btn sm ghost" data-act="add-opt">+ Add option</button>' : '';
    return rows + add;
  }

  function imageHTML(q) {
    if (q.image) {
      return `<div class="img-set">
          <img src="${U.esc(q.image)}" alt="">
          <div>
            <label class="fld">Image description (read aloud by screen readers)
              <input type="text" data-f="imageAlt" value="${U.esc(q.imageAlt)}" maxlength="200" placeholder="e.g. Diagram of a leaf cell">
            </label>
            <button type="button" class="btn sm ghost danger" data-act="img-remove">Remove image</button>
          </div>
        </div>`;
    }
    return `<div class="img-add">
        <label class="btn sm">${U.icon.image} Upload image<input type="file" accept="image/*" data-f="imageFile" class="visually-hidden"></label>
        <input type="url" data-f="imageUrl" placeholder="…or paste an image link (https://…)" aria-label="Image link">
      </div>`;
  }

  function cardHTML(q, i, errors) {
    const hasPlayer = !!(E && E.player);
    return `<li class="q-card${errors.length ? ' has-error' : ''}" id="qc-${U.esc(q.id)}" data-qid="${U.esc(q.id)}">
      <div class="q-head">
        <span class="q-num" aria-hidden="true">${i + 1}</span>
        <label class="time-fld">Pause at <input type="text" class="tnum" data-f="time" value="${U.fmtTime(q.time)}" inputmode="numeric" aria-label="Question ${i + 1}: pause the video at (minutes:seconds)"></label>
        <button type="button" class="btn sm ghost" data-act="time-now"${hasPlayer ? '' : ' disabled'} title="Set to the preview video's current time">Use video time</button>
        <select data-f="type" aria-label="Question type">
          <option value="mcq"${q.type === 'mcq' ? ' selected' : ''}>Multiple choice</option>
          <option value="tf"${q.type === 'tf' ? ' selected' : ''}>True / false</option>
        </select>
        <span class="q-head-end">
          <button type="button" class="icon-btn" data-act="preview"${hasPlayer ? '' : ' disabled'} aria-label="Play the 5 seconds before this checkpoint" title="Preview this moment">${U.icon.play}</button>
          <button type="button" class="icon-btn danger" data-act="del-q" aria-label="Delete question ${i + 1}" title="Delete question">${U.icon.trash}</button>
        </span>
      </div>
      <label class="fld">Question
        <textarea data-f="prompt" rows="2" maxlength="300" placeholder="What should the learner have understood by this point?">${U.esc(q.prompt)}</textarea>
      </label>
      <div class="fld-group"><span class="fld-label">Image <span class="muted">(optional)</span></span>${imageHTML(q)}</div>
      <fieldset class="answers">
        <legend>Answers · select the correct one</legend>
        ${answersHTML(q)}
      </fieldset>
      <div class="two">
        <label class="fld">Hint after a wrong answer
          <textarea data-f="hint" rows="2" maxlength="300" placeholder="Point to what to rewatch, without giving the answer away">${U.esc(q.hint)}</textarea>
        </label>
        <label class="fld">Explanation after a correct answer
          <textarea data-f="explanation" rows="2" maxlength="400" placeholder="Why this answer is right">${U.esc(q.explanation)}</textarea>
        </label>
      </div>
      <div class="replay-fld">
        <label>“Replay section” starts at <input type="text" class="tnum" data-f="replayFrom" value="${U.fmtTime(q.replayFrom)}" inputmode="numeric"></label>
        <button type="button" class="btn sm ghost" data-act="replay-now"${hasPlayer ? '' : ' disabled'}>Use video time</button>
      </div>
      <ul class="q-errors">${errors.map((m) => `<li>${U.esc(m)}</li>`).join('')}</ul>
    </li>`;
  }

  function renderQuestions() {
    if (!E) return;
    const qs = E.lesson.questions;
    const v = E.showErrors ? Store.validateLesson(currentLesson()) : null;
    el.eCount.textContent = qs.length ? `(${qs.length})` : '';
    el.qEmpty.hidden = qs.length > 0;
    el.qList.innerHTML = qs.map((q, i) => cardHTML(q, i, v ? v.byQ[q.id] || [] : [])).join('');
    renderMarks();
    renderErrorBox(v);
  }

  /** Re-render but keep the cursor in the field the creator was using. */
  function rerender() {
    const a = document.activeElement;
    const card = a && a.closest ? a.closest('.q-card') : null;
    const key = card && a.dataset.f ? { qid: card.dataset.qid, f: a.dataset.f, k: a.dataset.k } : null;
    renderQuestions();
    if (!key) return;
    const sel = `.q-card[data-qid="${CSS.escape(key.qid)}"] [data-f="${key.f}"]${key.k != null ? `[data-k="${key.k}"]` : ''}`;
    const target = U.$(sel, el.qList);
    if (target) target.focus({ preventScroll: true });
  }

  /** Update the error messages in place (keeps focus while typing). */
  function refreshErrors() {
    if (!E || !E.showErrors) return;
    const v = Store.validateLesson(currentLesson());
    U.$$('.q-card', el.qList).forEach((card) => {
      const errs = v.byQ[card.dataset.qid] || [];
      card.classList.toggle('has-error', errs.length > 0);
      U.$('.q-errors', card).innerHTML = errs.map((m) => `<li>${U.esc(m)}</li>`).join('');
    });
    renderErrorBox(v);
  }

  function renderErrorBox(v) {
    if (!v || !v.count) { el.eErrors.hidden = true; el.eErrors.innerHTML = ''; return; }
    const qs = E.lesson.questions;
    const items = [
      ...v.general.map((m) => `<li>${U.esc(m)}</li>`),
      ...qs.filter((q) => v.byQ[q.id]).map((q) => {
        const n = qs.indexOf(q) + 1;
        return `<li><button type="button" data-goto="${U.esc(q.id)}">Question ${n} (${U.fmtTime(q.time)})</button>: ${U.esc(v.byQ[q.id][0])}${v.byQ[q.id].length > 1 ? ` (+${v.byQ[q.id].length - 1} more)` : ''}</li>`;
      }),
    ];
    el.eErrors.innerHTML = `<strong>${v.count} thing${v.count === 1 ? '' : 's'} to fix before saving</strong><ul>${items.join('')}</ul>`;
    el.eErrors.hidden = false;
  }

  function flashCard(qid, focusField) {
    const card = document.getElementById(`qc-${qid}`);
    if (!card) return;
    card.scrollIntoView({ behavior: U.scrollBehavior(), block: 'center' });
    card.classList.add('is-flash');
    setTimeout(() => card.classList.remove('is-flash'), 1400);
    if (focusField) {
      const f = U.$(`[data-f="${focusField}"]`, card);
      if (f) setTimeout(() => f.focus({ preventScroll: true }), 300);
    }
  }

  /* ---------- Editing ---------- */

  function currentLesson() {
    E.lesson.title = el.eTitle.value.trim();
    E.lesson.description = el.eDesc.value.trim();
    return E.lesson;
  }

  function sortQuestions() {
    E.lesson.questions.sort((a, b) => a.time - b.time);
  }

  function findNear(time, exceptId) {
    return E.lesson.questions.find((q) => q.id !== exceptId && Math.abs(q.time - time) < Store.MIN_GAP);
  }

  function addQuestion(time) {
    const t = Math.max(1, Math.round(time));
    const near = findNear(t);
    if (near) {
      U.toast(`There is already a question at ${U.fmtTime(near.time)}.`);
      flashCard(near.id, 'prompt');
      return;
    }
    const q = Store.normalizeQuestion({ time: t, type: 'mcq', options: ['', '', '', ''], answer: 0, replayFrom: Math.max(0, t - 20) });
    E.lesson.questions.push(q);
    sortQuestions();
    setDirty(true);
    renderQuestions();
    flashCard(q.id, 'prompt');
  }

  function setQuestionTime(q, value) {
    const old = q.time;
    q.time = value;
    // Keep the replay start 20 s before the checkpoint unless the creator changed it.
    if (q.replayFrom === Math.max(0, old - 20)) q.replayFrom = Math.max(0, value - 20);
    sortQuestions();
    setDirty(true);
  }

  function questionOf(node) {
    const card = node.closest && node.closest('.q-card');
    return card ? E.lesson.questions.find((q) => q.id === card.dataset.qid) : null;
  }

  function onListInput(e) {
    const f = e.target.dataset.f;
    const q = f && questionOf(e.target);
    if (!q) return;
    if (f === 'prompt' || f === 'hint' || f === 'explanation' || f === 'imageAlt') q[f] = e.target.value;
    else if (f === 'option') q.options[Number(e.target.dataset.k)] = e.target.value;
    else return;
    setDirty(true);
    refreshErrors();
  }

  function onListChange(e) {
    const f = e.target.dataset.f;
    const q = f && questionOf(e.target);
    if (!q) return;
    const card = e.target.closest('.q-card');

    if (f === 'time' || f === 'replayFrom') {
      const parsed = U.parseTime(e.target.value);
      if (!Number.isFinite(parsed)) {
        e.target.value = U.fmtTime(q[f]);
        U.toast('Type a time as minutes:seconds, like 1:25.', 'bad');
        return;
      }
      const value = Math.max(0, Math.round(parsed));
      if (f === 'time') {
        setQuestionTime(q, value);
        // Re-render after the browser has moved focus, so the cursor lands where the creator tabbed to.
        setTimeout(() => { rerender(); flashCard(q.id); }, 0);
      } else {
        q.replayFrom = value;
        e.target.value = U.fmtTime(value);
        setDirty(true);
        refreshErrors();
      }
      return;
    }

    if (f === 'type') {
      const type = e.target.value;
      if (type === q.type) return;
      if (type === 'tf') { q.savedOptions = q.options; q.options = ['True', 'False']; q.answer = 0; }
      else { q.options = q.savedOptions || ['', '', '', '']; q.answer = 0; delete q.savedOptions; }
      q.type = type;
      setDirty(true);
      rerender();
      return;
    }

    if (f === 'answer') {
      q.answer = Number(e.target.value);
      U.$$('.ans-row', card).forEach((row, k) => row.classList.toggle('is-correct', k === q.answer));
      setDirty(true);
      refreshErrors();
      return;
    }

    if (f === 'imageUrl') {
      const url = e.target.value.trim();
      if (!url) return;
      if (!/^https?:\/\/\S+$/i.test(url)) { U.toast('Paste a full image link that starts with https://', 'bad'); return; }
      q.image = url;
      q.imageAlt = '';
      setDirty(true);
      rerender();
      return;
    }

    if (f === 'imageFile') {
      const file = e.target.files && e.target.files[0];
      if (!file) return;
      U.imageToDataURL(file)
        .then((data) => {
          q.image = data;
          q.imageAlt = '';
          setDirty(true);
          renderQuestions();
          const alt = U.$(`#qc-${CSS.escape(q.id)} [data-f="imageAlt"]`);
          if (alt) alt.focus();
        })
        .catch((err) => U.toast(err.message, 'bad'));
    }
  }

  function onListClick(e) {
    const btn = e.target.closest('[data-act]');
    if (!btn || btn.disabled) return;
    const q = questionOf(btn);
    if (!q) return;
    const act = btn.dataset.act;

    if (act === 'del-q') {
      const n = E.lesson.questions.indexOf(q) + 1;
      U.confirm({
        title: `Delete question ${n}?`,
        message: q.prompt.trim() ? `“${q.prompt.trim().slice(0, 120)}”` : 'This question has no text yet.',
        ok: 'Delete',
        danger: true,
      }).then((ok) => {
        if (!ok || !E) return;
        E.lesson.questions = E.lesson.questions.filter((x) => x !== q);
        setDirty(true);
        renderQuestions();
      });
    } else if (act === 'add-opt') {
      if (q.options.length >= Store.MAX_OPTIONS) return;
      q.options.push('');
      setDirty(true);
      renderQuestions();
      const inputs = U.$$(`#qc-${CSS.escape(q.id)} [data-f="option"]`);
      if (inputs.length) inputs[inputs.length - 1].focus();
    } else if (act === 'del-opt') {
      const k = Number(btn.dataset.k);
      if (q.options.length <= 2) return;
      q.options.splice(k, 1);
      if (q.answer === k) q.answer = 0;
      else if (q.answer > k) q.answer -= 1;
      setDirty(true);
      renderQuestions();
    } else if (act === 'img-remove') {
      q.image = '';
      q.imageAlt = '';
      setDirty(true);
      renderQuestions();
    } else if (act === 'time-now' && E.player) {
      E.player.pause();
      const t = Math.max(1, Math.round(E.player.time()));
      const near = findNear(t, q.id);
      if (near) { U.toast(`Question ${E.lesson.questions.indexOf(near) + 1} is already at ${U.fmtTime(near.time)}.`, 'bad'); return; }
      setQuestionTime(q, t);
      renderQuestions();
      flashCard(q.id);
    } else if (act === 'replay-now' && E.player) {
      E.player.pause();
      q.replayFrom = Math.round(E.player.time());
      U.$(`#qc-${CSS.escape(q.id)} [data-f="replayFrom"]`).value = U.fmtTime(q.replayFrom);
      setDirty(true);
      refreshErrors();
    } else if (act === 'preview' && E.player) {
      E.player.seek(Math.max(0, q.time - 5));
      E.stopAt = q.time;
      E.player.play();
      if (window.innerWidth < 960) el.edMount.closest('.card').scrollIntoView({ behavior: U.scrollBehavior(), block: 'start' });
    }
  }

  /* ---------- Save / export / preview ---------- */

  function save({ quiet = false } = {}) {
    if (!E) return false;
    const lesson = currentLesson();
    if (E.player) { const d = E.player.duration(); if (d) lesson.duration = Math.round(d); }
    const v = Store.validateLesson(lesson);
    E.showErrors = true;
    if (v.count) {
      renderQuestions();
      el.eErrors.scrollIntoView({ behavior: U.scrollBehavior(), block: 'center' });
      U.toast(`Fix ${v.count} thing${v.count === 1 ? '' : 's'} before saving.`, 'bad');
      return false;
    }
    const clean = Store.normalizeLesson(lesson);
    if (!Store.save(clean)) {
      U.toast('Couldn’t save: browser storage is full. Use smaller images or image links.', 'bad');
      return false;
    }
    E.lesson = clean;
    E.showErrors = false;
    setDirty(false);
    renderQuestions();
    if (E.isNew) {
      E.isNew = false;
      el.eHeading.textContent = 'Edit lesson';
      history.replaceState(null, '', `#/edit/${encodeURIComponent(clean.id)}`);
      if (IVL.App) IVL.App.syncRoute();
    }
    if (!quiet) U.toast('Lesson saved.', 'good');
    return true;
  }

  function exportFile() {
    const lesson = Store.normalizeLesson(currentLesson());
    U.download(`${U.slug(lesson.title)}.json`, Store.exportLesson(lesson));
    U.toast('Lesson file downloaded. Use “Import lesson file” on the Lessons page to load it elsewhere.');
  }

  function preview() {
    if (save({ quiet: true })) location.hash = `#/watch/${encodeURIComponent(E.lesson.id)}`;
  }

  /* ---------- Wiring ---------- */

  function init() {
    ['eHeading', 'eDirty', 'eTitle', 'eDesc', 'eUrl', 'eUrlHint', 'eLoad', 'edMount', 'edEmpty', 'edTrack', 'edFill',
      'edMarks', 'edNow', 'eAddAt', 'eAdd', 'eCount', 'eErrors', 'qList', 'qEmpty', 'eSave', 'ePreview', 'eExport']
      .forEach((id) => { el[id] = document.getElementById(id); });

    el.eTitle.addEventListener('input', () => { if (E) { setDirty(true); refreshErrors(); } });
    el.eDesc.addEventListener('input', () => { if (E) setDirty(true); });
    el.eLoad.addEventListener('click', () => { if (E) loadUrl(); });
    el.eUrl.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); loadUrl(); } });
    el.eUrl.addEventListener('change', () => { if (E && el.eUrl.value.trim()) loadUrl(); });

    el.eAddAt.addEventListener('click', () => {
      if (!E || !E.player) return;
      E.player.pause();
      addQuestion(E.player.time());
    });
    el.eAdd.addEventListener('click', () => {
      if (!E) return;
      // Adds a question 30 s after the last one; the creator can then type or set its time.
      const qs = E.lesson.questions;
      const d = E.lesson.duration;
      let t = qs.length ? qs[qs.length - 1].time + 30 : 30;
      if (d && t > d - 1) t = d - 1;
      while (findNear(t) && t > 1) t -= Store.MIN_GAP;
      addQuestion(t);
    });

    el.edTrack.addEventListener('click', (e) => {
      if (!E) return;
      const mark = e.target.closest('.mark');
      if (mark) { flashCard(mark.dataset.qid); return; }
      if (!E.player) return;
      const r = el.edTrack.getBoundingClientRect();
      E.stopAt = null;
      E.player.seek(U.clamp((e.clientX - r.left) / r.width, 0, 1) * trackLength());
    });

    el.qList.addEventListener('input', onListInput);
    el.qList.addEventListener('change', onListChange);
    el.qList.addEventListener('click', onListClick);
    el.eErrors.addEventListener('click', (e) => {
      const b = e.target.closest('[data-goto]');
      if (b) flashCard(b.dataset.goto);
    });

    el.eSave.addEventListener('click', () => save());
    el.ePreview.addEventListener('click', preview);
    el.eExport.addEventListener('click', exportFile);
    document.addEventListener('keydown', (e) => {
      if (E && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's' && !document.getElementById('view-editor').hidden) {
        e.preventDefault();
        save();
      }
    });
  }

  IVL.Editor = { init, open, close, isDirty, discard };
})(window.IVL);
