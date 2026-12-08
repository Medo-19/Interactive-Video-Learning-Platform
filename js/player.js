/* One small player interface over two kinds of video:
     - YouTube, through the YouTube IFrame Player API
     - a direct video file (.mp4 / .webm), through the HTML5 <video> element
   Both give: play(), pause(), seek(seconds), time(), duration(), rate(), state(), destroy()
   state() is one of: 'unstarted' | 'playing' | 'paused' | 'buffering' | 'ended' */
(function (IVL) {
  'use strict';

  let apiPromise = null;

  /** Load https://www.youtube.com/iframe_api once and resolve with window.YT. */
  function loadYouTubeAPI(timeoutMs = 12000) {
    if (window.YT && typeof window.YT.Player === 'function') return Promise.resolve(window.YT);
    if (apiPromise) return apiPromise;
    apiPromise = new Promise((resolve, reject) => {
      const previous = window.onYouTubeIframeAPIReady;
      const timer = setTimeout(() => { apiPromise = null; reject(new Error('yt-timeout')); }, timeoutMs);
      window.onYouTubeIframeAPIReady = () => {
        clearTimeout(timer);
        if (typeof previous === 'function') { try { previous(); } catch (e) { /* ignore */ } }
        resolve(window.YT);
      };
      const script = document.createElement('script');
      script.src = 'https://www.youtube.com/iframe_api';
      script.async = true;
      script.onerror = () => { clearTimeout(timer); apiPromise = null; script.remove(); reject(new Error('yt-blocked')); };
      document.head.appendChild(script);
    });
    return apiPromise;
  }

  const YT_STATES = { '-1': 'unstarted', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'unstarted' };

  function youTubeError(code) {
    switch (Number(code)) {
      case 2: return 'The YouTube link looks wrong. Check the video ID.';
      case 5: return 'This video can’t be played in the browser’s HTML5 player.';
      case 100: return 'This YouTube video was removed or is private.';
      case 101:
      case 150: return 'The owner of this video doesn’t allow it to be played on other websites. Choose another video.';
      case 153: return 'YouTube refused to load the player because the page sent no referrer. Open the app through a web server rather than as a file (see README).';
      default: return `YouTube reported an error (code ${code}).`;
    }
  }

  function createYouTube(mount, videoId, cb) {
    return loadYouTubeAPI().then((YT) => new Promise((resolve, reject) => {
      mount.innerHTML = '';
      const host = document.createElement('div');
      mount.appendChild(host);
      const playerVars = { rel: 0, playsinline: 1, modestbranding: 1, iv_load_policy: 3, enablejsapi: 1 };
      if (/^https?:$/.test(location.protocol)) playerVars.origin = location.origin;

      let ready = false;
      let yt = null;
      const api = {
        kind: 'youtube',
        play: () => yt.playVideo(),
        pause: () => yt.pauseVideo(),
        seek: (t) => yt.seekTo(Math.max(0, t), true),
        time: () => (yt && yt.getCurrentTime ? yt.getCurrentTime() || 0 : 0),
        duration: () => (yt && yt.getDuration ? yt.getDuration() || 0 : 0),
        rate: () => (yt && yt.getPlaybackRate ? yt.getPlaybackRate() || 1 : 1),
        state: () => (yt && yt.getPlayerState ? YT_STATES[yt.getPlayerState()] || 'unstarted' : 'unstarted'),
        // Remove only this player's own elements: a newer player may already share the mount.
        destroy: () => {
          let frame = null;
          try { frame = yt.getIframe ? yt.getIframe() : null; } catch (e) { /* not ready */ }
          try { yt.destroy(); } catch (e) { /* already gone */ }
          if (frame && frame.isConnected) frame.remove();
          if (host.isConnected) host.remove();
        },
      };

      yt = new YT.Player(host, {
        videoId,
        width: '100%',
        height: '100%',
        playerVars,
        events: {
          onReady: () => { ready = true; resolve(api); },
          onStateChange: (e) => { if (cb.onState) cb.onState(YT_STATES[e.data] || 'unstarted'); },
          onError: (e) => {
            const msg = youTubeError(e.data);
            if (!ready) { ready = true; reject(new Error(msg)); } else if (cb.onError) cb.onError(msg);
          },
        },
      });
    }));
  }

  function createFile(mount, url, cb) {
    return new Promise((resolve, reject) => {
      mount.innerHTML = '';
      const video = document.createElement('video');
      video.src = url;
      video.controls = true;
      video.playsInline = true;
      video.preload = 'metadata';
      mount.appendChild(video);
      const emit = (s) => { if (cb.onState) cb.onState(s); };
      const api = {
        kind: 'file',
        play: () => { const p = video.play(); if (p && p.catch) p.catch(() => {}); },
        pause: () => video.pause(),
        seek: (t) => { video.currentTime = Math.max(0, t); },
        time: () => video.currentTime || 0,
        duration: () => (Number.isFinite(video.duration) ? video.duration : 0),
        rate: () => video.playbackRate || 1,
        state: () => {
          if (video.ended) return 'ended';
          if (video.paused) return video.currentTime > 0 ? 'paused' : 'unstarted';
          return 'playing';
        },
        destroy: () => { video.pause(); video.removeAttribute('src'); video.load(); video.remove(); },
      };
      video.addEventListener('loadedmetadata', () => resolve(api), { once: true });
      video.addEventListener('error', () => reject(new Error('The video file couldn’t be loaded. Check that the link points straight to an .mp4 or .webm file.')), { once: true });
      video.addEventListener('playing', () => emit('playing'));
      video.addEventListener('pause', () => { if (!video.ended) emit('paused'); });
      video.addEventListener('ended', () => emit('ended'));
      video.addEventListener('waiting', () => emit('buffering'));
    });
  }

  /**
   * createPlayer(mountElement, source, { onState(state), onError(message) }) -> Promise<player>
   * Rejects with Error('yt-timeout' | 'yt-blocked') when the YouTube API script can't load.
   */
  IVL.createPlayer = (mount, source, callbacks = {}) => {
    if (!source) return Promise.reject(new Error('This lesson has no video.'));
    return source.type === 'youtube'
      ? createYouTube(mount, source.id, callbacks)
      : createFile(mount, source.url, callbacks);
  };

  IVL.playerLoadMessage = (err) => {
    const m = err && err.message;
    if (m === 'yt-timeout' || m === 'yt-blocked') {
      if (location.protocol === 'file:') return 'YouTube videos can’t play when this page is opened as a file. Start a local web server or publish it (see README).';
      return 'The YouTube player couldn’t be loaded. Check your internet connection, or turn off any script or ad blocker for this page, then reload.';
    }
    return m || 'The video could not be loaded.';
  };
})(window.IVL);
