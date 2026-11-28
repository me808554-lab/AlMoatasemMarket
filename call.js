/*
 * المكالمات الصوتية داخل الموقع (WebRTC)، مشتركة بين موقع الزبائن ولوحة الإدارة.
 * الصوت يمشي مباشرة بين الجهازين. Firestore (calls/{uid}) يستعمل فقط لإشارة الرنين وتبادل عرض/جواب الاتصال.
 *
 * الدورة: المتصل يكتب calls/{uid} بحالة ringing مع offer ← الطرف الثاني (والموقع مفتوح عنده) تظهر له شاشة رنين
 * ← الرد يكتب answer وحالة active ← الصوت يتصل ← أي طرف ينهي فتصير الحالة ended.
 * لا ردّ خلال 30 ثانية = «لم يرد» ويُكتب سطر «مكالمة فائتة» بالشات.
 * حد معروف: الرنين يصل فقط والموقع مفتوح عند الطرف الثاني (حتى بالخلفية). المغلق تماماً يحتاج Cloud Functions وخطة Blaze.
 */
(function (DK) {
  'use strict';

  const esc = DK.utils.escapeHtml;
  const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];
  const RING_MS = 30000;   // مدة الرنين قبل «لم يرد»
  const FRESH_MS = 60000;  // مكالمة أقدم من هذا لا ترنّ
  const SHOP = 'أسواق المعتصم';

  const svg = (body) => `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false">${body}</svg>`;
  const ICON = {
    phone: svg('<path d="M6.600 10.800a15.100 15.100 0 0 0 6.600 6.600l2.200-2.200a1 1 0 0 1 1-.250c1.100.360 2.300.550 3.600.550a1 1 0 0 1 1 1V20a1 1 0 0 1-1 1C10.600 21 3 13.400 3 4a1 1 0 0 1 1-1h3.500a1 1 0 0 1 1 1c0 1.300.200 2.500.550 3.600a1 1 0 0 1-.250 1Z"/>'),
    hangup: svg('<path d="M12 8.500c-2.700 0-5.200.800-7.300 2.200a1.500 1.500 0 0 0-.450 2l1.300 2.100a1.200 1.200 0 0 0 1.500.500l2.400-1a1.200 1.200 0 0 0 .750-1.100V10.800a10.500 10.500 0 0 1 3.600 0v1.400c0 .500.300.950.750 1.100l2.400 1a1.200 1.200 0 0 0 1.500-.500l1.300-2.100a1.500 1.500 0 0 0-.450-2A14 14 0 0 0 12 8.500Z"/>'),
    mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
    micOff: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21M4 4l16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
    speaker: svg('<path d="M4 9.500v5h3.500l5 4v-13l-5 4Z"/><path d="M16 8.500a5 5 0 0 1 0 7M18.500 6a8.500 8.500 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  };

  const supported = () => typeof RTCPeerConnection !== 'undefined' && typeof navigator !== 'undefined'
    && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) && window.isSecureContext !== false;
  const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s)) % 60).padStart(2, '0')}`;
  const say = (m) => { if (DK.ui && DK.ui.toast) DK.ui.toast(m); };
  const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, '0')).join('');
  const other = (role) => (role === 'admin' ? 'user' : 'admin');

  let cfg = null;          // { role, store, myName(), nameOf(uid), log(uid, text) }
  let S = null;            // المكالمة الحالية
  let offDocs = null;      // اشتراك المستندات
  let watchedUid = '';
  const seen = new Set();  // مكالمات سبق عرضها (لا ترنّ مرتين)

  /* ---------------- الصوت: رنين وصدى الاتصال ---------------- */

  let actx = null;
  let ringTimer = 0;
  function unlock() {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!actx) actx = new Ctx();
    if (actx.state === 'suspended') actx.resume().catch(() => {});
  }
  ['pointerdown', 'keydown', 'touchstart'].forEach((ev) => document.addEventListener(ev, unlock, { passive: true }));

  function beep(freq, at, len, vol) {
    const osc = actx.createOscillator();
    const gain = actx.createGain();
    osc.type = 'sine';
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
    osc.connect(gain).connect(actx.destination);
    osc.start(at);
    osc.stop(at + len + 0.03);
  }

  function ringOnce(kind) {
    if (kind === 'in' && navigator.vibrate && navigator.userActivation && navigator.userActivation.hasBeenActive) {
      try { navigator.vibrate([500, 250, 500]); } catch (err) { /* غير مسموح */ }
    }
    if (!actx || actx.state !== 'running') return;
    const t = actx.currentTime + 0.03;
    if (kind === 'in') { [880, 1320, 880, 1320].forEach((f, i) => beep(f, t + i * 0.22, 0.2, 0.5)); } else beep(425, t, 1.2, 0.12);
  }

  function startRing(kind) {
    stopRing();
    ringOnce(kind);
    ringTimer = setInterval(() => ringOnce(kind), kind === 'in' ? 2600 : 3200);
  }
  function stopRing() {
    if (ringTimer) clearInterval(ringTimer);
    ringTimer = 0;
    if (navigator.vibrate) { try { navigator.vibrate(0); } catch (err) { /* لا شيء */ } }
  }

  /* ---------------- إشعار النظام (الصفحة بالخلفية) ---------------- */

  async function notice(body) {
    if (!('Notification' in window) || Notification.permission !== 'granted') return;
    const options = { body, icon: 'assets/icons/icon-192.png', tag: 'dk-call', renotify: true, requireInteraction: true, vibrate: [500, 250, 500, 250, 500], data: { url: cfg.role === 'admin' ? './admin.html' : './' } };
    try {
      const reg = 'serviceWorker' in navigator ? await navigator.serviceWorker.getRegistration() : null;
      if (reg && reg.showNotification) await reg.showNotification('مكالمة واردة', options);
      else new Notification('مكالمة واردة', options);
    } catch (err) { console.warn('call notice', err); }
  }
  function closeNotice() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistration()
      .then((reg) => reg && reg.getNotifications ? reg.getNotifications({ tag: 'dk-call' }) : [])
      .then((list) => list.forEach((n) => n.close()))
      .catch(() => {});
  }

  /* ---------------- الشاشة ---------------- */

  let root = null;
  let audio = null;
  let tick = 0;

  function ensureUi() {
    if (root) return;
    root = document.createElement('div');
    root.id = 'call-ui';
    root.className = 'callui';
    root.hidden = true;
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'مكالمة صوتية');
    document.body.appendChild(root);
    audio = document.createElement('audio');
    audio.setAttribute('playsinline', '');
    audio.autoplay = true;
    document.body.appendChild(audio);
    root.addEventListener('click', (e) => {
      const b = e.target.closest('[data-call]');
      if (!b) return;
      const act = b.dataset.call;
      if (act === 'answer') answer();
      else if (act === 'decline') finish('declined', true);
      else if (act === 'end') { if (S && S.phase === 'calling') finish('missed', true, 'cancel'); else finish('ended', true); }
      else if (act === 'mute') toggleMute();
      else if (act === 'speaker') toggleSpeaker();
    });
  }

  const STATUS = { calling: 'جاري الاتصال…', ringing: 'مكالمة صوتية واردة', connecting: 'جاري الربط…' };
  const initial = (name) => String(name || '؟').trim().charAt(0) || '؟';

  function statusText() {
    if (!S) return '';
    if (S.phase === 'active') return fmt((Date.now() - S.startedAt) / 1000);
    return STATUS[S.phase] || '';
  }

  function paint() {
    ensureUi();
    if (!S) {
      root.hidden = true;
      root.innerHTML = '';
      document.body.classList.remove('has-call');
      return;
    }
    const ringing = S.phase === 'ringing';
    const avatar = S.role === 'user' ? DK.icons && DK.icons.shop ? DK.icons.shop : esc(initial(S.name)) : esc(initial(S.name));
    root.innerHTML = `
      <div class="callui__top">
        <span class="callui__avatar${S.phase === 'active' ? '' : ' is-pulse'}" aria-hidden="true">${avatar}</span>
        <h2 dir="auto">${esc(S.name)}</h2>
        <p class="callui__status" data-call-status aria-live="polite">${esc(statusText())}</p>
      </div>
      <div class="callui__actions">
        ${ringing ? `
          <button type="button" class="callbtn callbtn--no" data-call="decline" aria-label="رفض">${ICON.hangup}<span>رفض</span></button>
          <button type="button" class="callbtn callbtn--yes" data-call="answer" aria-label="ردّ">${ICON.phone}<span>ردّ</span></button>`
        : `
          <button type="button" class="callbtn callbtn--mute${S.speaker ? ' is-on' : ''}" data-call="speaker" aria-pressed="${S.speaker ? 'true' : 'false'}" aria-label="مكبر الصوت">${ICON.speaker}<span>مكبر الصوت</span></button>
          <button type="button" class="callbtn callbtn--mute${S.muted ? ' is-on' : ''}" data-call="mute" aria-pressed="${S.muted ? 'true' : 'false'}" aria-label="كتم الميكروفون">${S.muted ? ICON.micOff : ICON.mic}<span>${S.muted ? 'مكتوم' : 'كتم'}</span></button>
          <button type="button" class="callbtn callbtn--no" data-call="end" aria-label="إنهاء المكالمة">${ICON.hangup}<span>إنهاء</span></button>`}
      </div>`;
    root.hidden = false;
    document.body.classList.add('has-call');
  }

  function startTick() {
    clearInterval(tick);
    tick = setInterval(() => {
      const el = root && root.querySelector('[data-call-status]');
      if (el && S && S.phase === 'active') el.textContent = statusText();
    }, 1000);
  }

  function toggleMute() {
    if (!S || !S.stream) return;
    S.muted = !S.muted;
    S.stream.getAudioTracks().forEach((t) => { t.enabled = !S.muted; });
    paint();
  }

  /*
   * مكبر الصوت: يعمل على كل الأجهزة. الصوت الوارد يمر عبر مضخّم (Web Audio) فيرتفع بوضوح عند التفعيل،
   * وإن سمح المتصفح باختيار المخرج (setSinkId) نحوّله للمكبر أيضاً. آيفون لا يسمح للموقع باختيار المخرج لكن التضخيم يعمل.
   */
  const BOOST = 2.6;
  function routeRemote(c, stream) {
    audio.srcObject = stream;
    try {
      if (actx && actx.state === 'running') {
        c.src = actx.createMediaStreamSource(stream);
        c.gain = actx.createGain();
        c.gain.gain.value = c.speaker ? BOOST : 1;
        const comp = actx.createDynamicsCompressor(); // يمنع التشويش عند التضخيم
        c.src.connect(c.gain).connect(comp).connect(actx.destination);
        audio.muted = true; // الصوت يخرج من المضخّم فقط
      } else audio.muted = false;
    } catch (err) { console.warn('boost', err); audio.muted = false; }
    audio.play().catch(() => {});
  }

  async function toggleSpeaker() {
    if (!S || !audio) return;
    S.speaker = !S.speaker;
    if (S.gain) S.gain.gain.value = S.speaker ? BOOST : 1;
    else audio.volume = 1;
    paint();
    if (typeof audio.setSinkId === 'function' && navigator.mediaDevices.enumerateDevices) {
      try {
        let id = '';
        if (S.speaker) {
          const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
          const spk = outs.find((d) => /speaker|مكبر/i.test(d.label));
          id = spk ? spk.deviceId : '';
        }
        await audio.setSinkId(id);
      } catch (err) { /* التضخيم يكفي */ }
    }
  }

  /* ---------------- الاتصال ---------------- */

  async function getMic() {
    try {
      return await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (err) {
      console.error(err);
      say(err && err.name === 'NotAllowedError' ? 'اسمح للموقع باستخدام الميكروفون ثم أعد المحاولة' : 'ما لقينا ميكروفون على هذا الجهاز');
      return null;
    }
  }

  function newPc(c) {
    const pc = new RTCPeerConnection({ iceServers: STUN.concat(DK.config.iceServers || []) });
    pc.onicecandidate = (e) => {
      if (!e.candidate || S !== c) return;
      cfg.store.call.addIce(c.uid, { callId: c.callId, from: cfg.role, c: JSON.stringify(e.candidate.toJSON()) }).catch((err) => console.warn('ice', err));
    };
    pc.ontrack = (e) => {
      routeRemote(c, (e.streams && e.streams[0]) || new MediaStream([e.track]));
    };
    pc.onconnectionstatechange = () => {
      if (S !== c) return;
      const st = pc.connectionState;
      clearTimeout(c.dropTimer);
      if (st === 'connected') connected();
      else if (st === 'failed') finish('failed', true);
      else if (st === 'disconnected') c.dropTimer = setTimeout(() => { if (S === c && pc.connectionState !== 'connected') finish('failed', true); }, 8000);
    };
    c.pc = pc;
    return pc;
  }

  function connected() {
    if (!S || S.phase === 'active') return;
    stopRing();
    clearTimeout(S.ringTimeout);
    S.phase = 'active';
    S.startedAt = Date.now();
    paint();
    startTick();
  }

  function addRemoteIce(c, raw) {
    let cand;
    try { cand = JSON.parse(raw); } catch (err) { return; }
    if (c.remoteSet) c.pc.addIceCandidate(cand).catch(() => {});
    else c.queue.push(cand);
  }
  function flushIce(c) {
    c.remoteSet = true;
    c.queue.splice(0).forEach((cand) => c.pc.addIceCandidate(cand).catch(() => {}));
  }
  function watchIce(c) {
    c.offIce = cfg.store.call.watchIce(c.uid, c.callId, (x) => {
      if (S === c && x.from !== cfg.role && x.c) addRemoteIce(c, x.c);
    });
  }

  /* ينظّف كل شيء محلياً دون كتابة شيء في Firestore */
  function cleanup() {
    const c = S;
    S = null;
    stopRing();
    clearInterval(tick);
    closeNotice();
    if (c) {
      clearTimeout(c.ringTimeout);
      clearTimeout(c.dropTimer);
      if (c.offIce) c.offIce();
      if (c.src) { try { c.src.disconnect(); c.gain.disconnect(); } catch (err) { /* لا شيء */ } }
      if (c.stream) c.stream.getTracks().forEach((t) => t.stop());
      if (c.pc) { c.pc.onicecandidate = null; c.pc.ontrack = null; c.pc.onconnectionstatechange = null; try { c.pc.close(); } catch (err) { /* مغلق */ } }
    }
    if (audio) { audio.pause(); audio.srcObject = null; audio.muted = false; }
    paint();
  }

  /*
   * ينهي المكالمة. write: هل نكتب الحالة في Firestore (false عندما الطرف الثاني هو من أنهى).
   * by: من أنهى ('me' أو 'other') لاختيار الرسالة المناسبة.
   */
  function finish(reason, write, by) {
    const c = S;
    if (!c) return;
    const mine = by !== 'other';
    const secs = c.startedAt ? Math.round((Date.now() - c.startedAt) / 1000) : 0;
    if (write) cfg.store.call.end(c.uid, c.callId, reason, cfg.role).catch((err) => console.warn('end call', err));
    if (c.dir === 'out') {
      // المتصل وحده يسجّل سطر المكالمة بالشات حتى لا يتكرر
      const line = reason === 'missed' ? '📞 مكالمة فائتة' : c.startedAt ? `📞 مكالمة صوتية (${fmt(secs)})` : '';
      if (line && cfg.log) Promise.resolve(cfg.log(c.uid, line)).catch((err) => console.warn('call log', err));
      cfg.store.call.clearIce(c.uid, c.callId).catch(() => {});
    }
    cleanup();
    if (reason === 'failed') say('تعذّر الاتصال. جرّب مرة ثانية أو استعمل الاتصال العادي.');
    else if (!mine && reason === 'declined') say('تم رفض المكالمة');
    else if (!mine && reason === 'missed') say('فاتتك مكالمة 📞');
    else if (!mine) say('انتهت المكالمة');
    else if (reason === 'missed' && by !== 'cancel') say('لم يرد');
  }

  /* ---------------- بدء مكالمة ---------------- */

  async function start(uid, name) {
    if (S) return;
    if (!cfg || !uid) return;
    if (!supported()) { say('المكالمات غير مدعومة على هذا المتصفح. استعمل الاتصال العادي أو واتساب.'); return; }
    unlock();
    const c = {
      uid, callId: rid(), dir: 'out', role: cfg.role, phase: 'calling', name: cfg.role === 'user' ? SHOP : (name || cfg.nameOf(uid) || 'زبون'),
      queue: [], remoteSet: false, muted: false, startedAt: 0,
    };
    S = c;
    paint();
    startRing('out');
    const stream = await getMic();
    if (S !== c) { if (stream) stream.getTracks().forEach((t) => t.stop()); return; }
    if (!stream) { cleanup(); return; }
    c.stream = stream;
    const pc = newPc(c);
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    try {
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      await cfg.store.call.start(uid, { callId: c.callId, from: cfg.role, name: cfg.myName(), offer: { type: offer.type, sdp: offer.sdp } });
    } catch (err) {
      console.error(err);
      if (S === c) { cleanup(); say('تعذّر بدء المكالمة. تأكد من الإنترنت ومن نشر قواعد Firestore.'); }
      return;
    }
    if (S !== c) return;
    watchIce(c);
    c.ringTimeout = setTimeout(() => { if (S === c && c.phase === 'calling') finish('missed', true); }, RING_MS);
  }

  /* ---------------- مكالمة واردة ---------------- */

  function incoming(uid, d) {
    if (S || seen.has(d.callId)) return;
    seen.add(d.callId);
    unlock();
    const c = {
      uid, callId: d.callId, dir: 'in', role: cfg.role, phase: 'ringing', offer: d.offer,
      name: cfg.role === 'user' ? SHOP : (cfg.nameOf(uid) || d.name || 'زبون'),
      queue: [], remoteSet: false, muted: false, startedAt: 0,
    };
    S = c;
    paint();
    startRing('in');
    if (document.hidden) notice(`${c.name} يتصل بك`);
    c.ringTimeout = setTimeout(() => { if (S === c && c.phase === 'ringing') cleanup(); }, RING_MS + 5000);
  }

  async function answer() {
    const c = S;
    if (!c || c.dir !== 'in' || c.phase !== 'ringing') return;
    unlock();
    stopRing();
    clearTimeout(c.ringTimeout);
    c.phase = 'connecting';
    paint();
    const stream = await getMic();
    if (S !== c) { if (stream) stream.getTracks().forEach((t) => t.stop()); return; }
    if (!stream) { finish('declined', true); return; }
    c.stream = stream;
    const pc = newPc(c);
    stream.getTracks().forEach((t) => pc.addTrack(t, stream));
    watchIce(c);
    try {
      await pc.setRemoteDescription(c.offer);
      flushIce(c);
      const ans = await pc.createAnswer();
      await pc.setLocalDescription(ans);
      const ok = await cfg.store.call.accept(c.uid, c.callId, { type: ans.type, sdp: ans.sdp });
      if (S !== c) return;
      if (!ok) { cleanup(); say('انتهت المكالمة'); return; }
    } catch (err) {
      console.error(err);
      if (S === c) { cleanup(); say('تعذّر الرد على المكالمة'); }
      return;
    }
    c.ringTimeout = setTimeout(() => { if (S === c && c.phase !== 'active') finish('failed', true); }, 20000);
  }

  /* ---------------- متابعة مستند المكالمة ---------------- */

  async function handle(uid, d) {
    if (!cfg || !d || !d.callId) return;
    const c = S;
    if (c && c.uid === uid && c.callId === d.callId) {
      if (c.dir === 'out' && d.state === 'active' && d.answer && c.phase === 'calling') {
        stopRing();
        clearTimeout(c.ringTimeout);
        c.phase = 'connecting';
        paint();
        c.ringTimeout = setTimeout(() => { if (S === c && c.phase !== 'active') finish('failed', true); }, 20000);
        try { await c.pc.setRemoteDescription(d.answer); flushIce(c); } catch (err) { console.error(err); if (S === c) finish('failed', true); }
      } else if (c.dir === 'in' && c.phase === 'ringing' && d.state === 'active') {
        cleanup(); // ردّ عليها جهاز آخر
      } else if (d.state === 'ended') {
        if (d.endedBy && d.endedBy === cfg.role) return; // أنا من أنهاها وقد نظّفت
        finish(d.reason || 'ended', false, 'other');
      }
      return;
    }
    if (!c && d.state === 'ringing' && d.from !== cfg.role && d.offer && Date.now() - d.updatedAt < FRESH_MS) incoming(uid, d);
  }

  function warn() {
    if (warn.done) return;
    warn.done = true;
    say('تعذّر متابعة المكالمات. انشر قواعد Firestore الجديدة (firestore.rules).');
  }

  DK.call = {
    icons: ICON,
    supported,
    active: () => !!S,

    /* options: { role: 'user'|'admin', store, myName(), nameOf(uid), log(uid, text) } */
    init(options) {
      cfg = options;
      if (!cfg.store || !cfg.store.call) return;
      if (cfg.role === 'admin' && !offDocs) {
        offDocs = cfg.store.call.watchAll((list) => list.forEach((d) => handle(d.id, d)), warn);
      }
    },

    /* موقع الزبائن: يتابع مستند مكالمات الزبون المسجّل فقط */
    sync(uid) {
      if (!cfg || cfg.role !== 'user' || !cfg.store.call) return;
      const next = uid || '';
      if (next === watchedUid) return;
      if (offDocs) { offDocs(); offDocs = null; }
      if (S) cleanup();
      watchedUid = next;
      if (next) offDocs = cfg.store.call.watchOne(next, (list) => list.forEach((d) => handle(next, d)), warn);
    },

    start,
    button: (attrs = '') => (supported() ? `<button type="button" class="chat__call" data-call-start ${attrs} aria-label="مكالمة صوتية">${ICON.phone}</button>` : ''),
  };

  document.addEventListener('click', (e) => {
    const b = e.target.closest && e.target.closest('[data-call-start]');
    if (!b || !cfg) return;
    start(b.dataset.callUid || watchedUid, b.dataset.callName);
  });

  // الصفحة تُغلق أثناء مكالمة: ننهيها بأفضل جهد حتى لا يبقى الطرف الثاني معلّقاً
  window.addEventListener('pagehide', () => { if (S && S.phase !== 'ringing') finish('ended', true); });
})(window.DK);
