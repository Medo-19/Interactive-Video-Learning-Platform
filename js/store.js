/* Lessons, results and settings, kept in the browser's localStorage.
   Also holds the lesson data model: normalising imported data and validating it. */
(function (IVL) {
  'use strict';

  const { U } = IVL;

  const KEYS = { lessons: 'ivl.lessons.v1', results: 'ivl.results.v1', settings: 'ivl.settings.v1' };
  const MIN_GAP = 2;           // seconds between two checkpoints
  const MAX_OPTIONS = 6;
  const memory = {};           // session copy; also the fallback when storage is blocked

  let storageOk = true;
  try {
    localStorage.setItem('ivl.probe', '1');
    localStorage.removeItem('ivl.probe');
  } catch (e) { storageOk = false; }

  function read(key, fallback) {
    if (key in memory) return U.clone(memory[key]);
    if (storageOk) {
      try {
        const raw = localStorage.getItem(key);
        if (raw != null) { memory[key] = JSON.parse(raw); return U.clone(memory[key]); }
      } catch (e) { /* corrupt or blocked: fall through */ }
    }
    return fallback;
  }

  function write(key, value) {
    memory[key] = U.clone(value);
    if (!storageOk) return true; // kept for this session only
    try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; }
  }

  /* ---------- Data model ----------
     Lesson   { id, title, description, credit, video: {type:'youtube', id} | {type:'file', url},
                duration, questions: Question[], sample, createdAt, updatedAt }
     Question { id, time, type: 'mcq' | 'tf', prompt, image, imageAlt, options[], answer (index),
                hint (shown after a wrong answer), explanation (shown after a right answer),
                replayFrom (where "Replay section" starts) } */

  function normalizeQuestion(q = {}) {
    const type = q.type === 'tf' ? 'tf' : 'mcq';
    const time = Math.max(0, Number(q.time) || 0);
    let options;
    if (type === 'tf') options = ['True', 'False'];
    else {
      options = (Array.isArray(q.options) ? q.options : []).map((o) => String(o ?? '')).slice(0, MAX_OPTIONS);
      while (options.length < 2) options.push('');
    }
    let answer = Number.isInteger(q.answer) ? q.answer : 0;
    if (type === 'tf' && typeof q.answer === 'boolean') answer = q.answer ? 0 : 1;
    answer = U.clamp(answer, 0, options.length - 1);
    const replay = Number(q.replayFrom);
    const image = typeof q.image === 'string' && /^(data:image\/|https?:\/\/)/i.test(q.image) ? q.image : '';
    return {
      id: typeof q.id === 'string' && q.id ? q.id : U.uid('q'),
      time,
      type,
      prompt: String(q.prompt ?? ''),
      image,
      imageAlt: image ? String(q.imageAlt ?? '') : '',
      options,
      answer,
      hint: String(q.hint ?? ''),
      explanation: String(q.explanation ?? ''),
      replayFrom: Number.isFinite(replay) && replay >= 0 && q.replayFrom !== '' && q.replayFrom != null ? replay : Math.max(0, time - 20),
    };
  }

  function normalizeLesson(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('This file does not contain a lesson.');
    let video = null;
    if (raw.video && typeof raw.video === 'object') {
      if (raw.video.type === 'youtube' && /^[\w-]{11}$/.test(raw.video.id || '')) video = { type: 'youtube', id: raw.video.id };
      else if (raw.video.url) video = U.parseVideoSource(raw.video.url);
    } else {
      video = U.parseVideoSource(raw.videoUrl || raw.video || '');
    }
    const questions = (Array.isArray(raw.questions) ? raw.questions : [])
      .map(normalizeQuestion)
      .sort((a, b) => a.time - b.time);
    const now = Date.now();
    return {
      id: typeof raw.id === 'string' && raw.id ? raw.id : U.uid('lesson'),
      title: String(raw.title ?? '').trim(),
      description: String(raw.description ?? '').trim(),
      credit: String(raw.credit ?? '').trim(),
      video,
      duration: Math.max(0, Number(raw.duration) || 0),
      questions,
      sample: !!raw.sample,
      createdAt: Number(raw.createdAt) || now,
      updatedAt: Number(raw.updatedAt) || now,
    };
  }

  /** Returns { general: [msg], byQ: { questionId: [msg] }, count } */
  function validateLesson(lesson) {
    const general = [];
    const byQ = {};
    let count = 0;
    const add = (qid, msg) => {
      count += 1;
      if (qid) (byQ[qid] = byQ[qid] || []).push(msg);
      else general.push(msg);
    };

    if (!String(lesson.title || '').trim()) add(null, 'Give the lesson a title.');
    if (!lesson.video) add(null, 'Add a working YouTube link (or a direct .mp4 link) and press Load.');
    if (!lesson.questions.length) add(null, 'Add at least one question.');

    const d = lesson.duration || 0;
    const sorted = [...lesson.questions].sort((a, b) => a.time - b.time);
    sorted.forEach((q, i) => {
      if (!Number.isFinite(q.time) || q.time < 1) add(q.id, 'Set a checkpoint time of at least 0:01.');
      else if (d && q.time > d - 0.5) add(q.id, `The checkpoint is after the video ends (${U.fmtTime(d)}).`);
      if (i > 0 && Math.abs(q.time - sorted[i - 1].time) < MIN_GAP) add(q.id, `This checkpoint is less than ${MIN_GAP} seconds after the previous one.`);
      if (!q.prompt.trim()) add(q.id, 'Write the question.');
      if (q.type === 'mcq') {
        const filled = q.options.map((o) => o.trim()).filter(Boolean);
        if (filled.length < 2) add(q.id, 'Give at least two answer options.');
        else if (filled.length < q.options.length) add(q.id, 'Fill in or remove the empty answer option.');
        else if (new Set(filled.map((o) => o.toLowerCase())).size !== filled.length) add(q.id, 'Two answer options are the same.');
        if (filled.length >= 2 && !(q.options[q.answer] || '').trim()) add(q.id, 'Mark which option is correct.');
      }
      if (!Number.isFinite(q.replayFrom) || q.replayFrom < 0) add(q.id, 'Set where the replay section starts.');
      else if (q.replayFrom >= q.time) add(q.id, 'The replay section must start before the checkpoint.');
    });
    return { general, byQ, count };
  }

  const Store = {
    MIN_GAP,
    MAX_OPTIONS,
    get persistent() { return storageOk; },

    lessons() {
      let list = read(KEYS.lessons, null);
      if (!Array.isArray(list)) {
        list = IVL.SAMPLE_LESSONS.map(normalizeLesson);
        write(KEYS.lessons, list);
        return list;
      }
      // Clean every stored lesson on the way out, so hand-edited or older data can't break the app.
      return list.map((l) => { try { return normalizeLesson(l); } catch (e) { return null; } }).filter(Boolean);
    },

    get(id) {
      return this.lessons().find((l) => l.id === id) || null;
    },

    /** Returns false if the browser refused to store it (usually: too many large images). */
    save(lesson) {
      const list = this.lessons();
      const clean = U.clone(lesson);
      clean.updatedAt = Date.now();
      const i = list.findIndex((l) => l.id === clean.id);
      if (i >= 0) list[i] = clean; else list.unshift(clean);
      return write(KEYS.lessons, list);
    },

    remove(id) {
      write(KEYS.lessons, this.lessons().filter((l) => l.id !== id));
      const results = read(KEYS.results, {});
      delete results[id];
      write(KEYS.results, results);
    },

    missingSamples() {
      const list = this.lessons();
      return IVL.SAMPLE_LESSONS.filter((s) => !list.some((l) => l.id === s.id));
    },

    restoreSamples() {
      const list = this.lessons();
      const missing = this.missingSamples();
      missing.forEach((s) => list.push(normalizeLesson(s)));
      write(KEYS.lessons, list);
      return missing.length;
    },

    /** Accepts one lesson, an array of lessons, or { lessons: [...] }. */
    importLessons(data) {
      const items = Array.isArray(data) ? data : (data && Array.isArray(data.lessons) ? data.lessons : [data]);
      if (!items.length) throw new Error('This file does not contain any lessons.');
      const list = this.lessons();
      const added = items.map((raw) => {
        const lesson = normalizeLesson(raw);
        if (!lesson.title) lesson.title = 'Imported lesson';
        if (list.some((l) => l.id === lesson.id)) lesson.id = U.uid('lesson');
        lesson.sample = false;
        list.unshift(lesson);
        return lesson;
      });
      if (!write(KEYS.lessons, list)) throw new Error('Browser storage is full. Remove a lesson or use smaller images.');
      return added;
    },

    exportLesson(lesson) {
      const { id, title, description, credit, video, duration, questions } = lesson;
      return JSON.stringify({ format: 'interactive-video-lesson', version: 1, id, title, description, credit, video, duration, questions }, null, 2);
    },

    result(id) {
      return read(KEYS.results, {})[id] || null;
    },

    saveResult(id, run) {
      const all = read(KEYS.results, {});
      const prev = all[id];
      all[id] = {
        last: run,
        best: !prev || run.score >= prev.best.score ? run : prev.best,
        runs: (prev ? prev.runs : 0) + 1,
      };
      write(KEYS.results, all);
      return all[id];
    },

    setting(key, fallback) {
      const s = read(KEYS.settings, {});
      return key in s ? s[key] : fallback;
    },

    setSetting(key, value) {
      const s = read(KEYS.settings, {});
      s[key] = value;
      write(KEYS.settings, s);
    },

    normalizeLesson,
    normalizeQuestion,
    validateLesson,
  };

  IVL.Store = Store;
})(window.IVL);
