/*
 * أدوات الشات المشتركة بين موقع الزبائن ولوحة الإدارة:
 * تنظيف النص، رسم الفقاعات (بشكل واتساب مع علامات القراءة)، الرسائل الصوتية (تسجيل + تشغيل)، وشريط الكتابة.
 *
 * الرسالة الصوتية: مستند الرسالة يحمل فقط voice:true و dur (ثواني) و wave (40 رقماً 0-9 لشكل الموجة)،
 * أما الصوت نفسه فيُحفظ بمستند منفصل chats/{uid}/audio/{messageId} ويُجلب عند الضغط على تشغيل،
 * حتى لا تُحمَّل كل الأصوات مع كل فتح للمحادثة. (لا نستخدم Firebase Storage لأنه يحتاج خطة Blaze.)
 */
(function (DK) {
  'use strict';

  const esc = DK.utils.escapeHtml;
  const MAX = 1000;            // يجب أن يطابق حد النص في firestore.rules
  const MAX_SECS = 60;         // أطول رسالة صوتية
  const MIN_MS = 800;          // أقصر من هذا يُعتبر ضغطة بالغلط
  const MAX_AUDIO = 700000;    // يجب أن يطابق حد حجم الصوت في firestore.rules (نص base64)
  const BARS = 40;
  const zone = 'Asia/Amman';
  const fmtTime = new Intl.DateTimeFormat('ar-JO-u-nu-latn', { timeZone: zone, hour: 'numeric', minute: '2-digit' });
  const fmtShort = new Intl.DateTimeFormat('ar-JO-u-nu-latn', { timeZone: zone, day: 'numeric', month: 'numeric' });
  const fmtKey = new Intl.DateTimeFormat('en-CA', { timeZone: zone });

  const svg = (body, fill) => `<svg viewBox="0 0 24 24" ${fill ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"'} aria-hidden="true" focusable="false">${body}</svg>`;
  const I = {
    play: svg('<path d="M8 5.500v13a1 1 0 0 0 1.500.860l10.500-6.500a1 1 0 0 0 0-1.720L9.500 4.640A1 1 0 0 0 8 5.500Z"/>', true),
    pause: svg('<rect x="6" y="5" width="4.200" height="14" rx="1.200"/><rect x="13.800" y="5" width="4.200" height="14" rx="1.200"/>', true),
    mic: svg('<rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" stroke="none"/><path d="M5.500 11a6.500 6.500 0 0 0 13 0M12 17.500V21"/>'),
    send: svg('<path d="M3.400 20.400 21 12 3.400 3.600l.1 6.500L15 12 3.500 13.900Z"/>', true),
    trash: svg('<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.500a1.500 1.500 0 0 0 1.500 1.500h7a1.500 1.500 0 0 0 1.500-1.500L18 7M9 7V4.500h6V7"/>'),
    tick: svg('<path d="m6 12.500 4 4L18 8"/>'),
    ticks: svg('<path d="m2.500 12.500 4 4L14 8M10 15.500l1 1L20 8"/>'),
    pin: svg('<path d="M12 21s-7-6.100-7-11.500A7 7 0 0 1 19 9.500C19 14.900 12 21 12 21Z"/><circle cx="12" cy="9.500" r="2.500"/>'),
    back: svg('<path d="M9 5l7 7-7 7"/>'),
  };

  function dayLabel(ms) {
    if (fmtKey.format(ms) === fmtKey.format(Date.now())) return 'اليوم';
    if (fmtKey.format(ms) === fmtKey.format(Date.now() - 86400000)) return 'أمس';
    return fmtShort.format(ms);
  }

  const fmtDur = (s) => `${Math.floor(s / 60)}:${String(Math.max(0, Math.floor(s)) % 60).padStart(2, '0')}`;
  const toast = (m) => { if (DK.ui && DK.ui.toast) DK.ui.toast(m); };

  /* ---------------- الفقاعات ---------------- */

  function waveHtml(wave) {
    const digits = /^[0-9]{1,60}$/.test(String(wave || '')) ? String(wave) : '';
    const list = digits ? digits.split('').map(Number) : Array.from({ length: BARS }, (_, i) => 3 + ((i * 7) % 5));
    return list.map((d) => `<i style="--h:${14 + d * 9}%"></i>`).join('');
  }

  /*
   * own: قيمة from التي تُعرض كرسالتي (user عند الزبون، admin في الإدارة).
   * opts.otherUnread: هل الطرف الثاني لم يقرأ المحادثة بعد؟ (يحدد لون علامتي القراءة)
   */
  function bubbles(messages, own, opts = {}) {
    let lastOtherAt = 0;
    messages.forEach((m) => { if (m.from !== own && m.createdAt > lastOtherAt) lastOtherAt = m.createdAt; });
    let lastDay = '';
    let prevFrom = '';
    return messages.map((m) => {
      const day = fmtKey.format(m.createdAt);
      let sep = '';
      if (day !== lastDay) { sep = `<p class="chat__day">${esc(dayLabel(m.createdAt))}</p>`; prevFrom = ''; }
      lastDay = day;
      const mine = m.from === own;
      const cls = `${mine ? 'msg--mine' : 'msg--theirs'}${prevFrom !== m.from ? ' msg--tail' : ''}`;
      prevFrom = m.from;
      const read = mine && (!opts.otherUnread || lastOtherAt > m.createdAt);
      const meta = `<span class="msg__meta"><time>${esc(fmtTime.format(m.createdAt))}</time>${mine ? `<span class="tick${read ? ' is-read' : ''}" aria-label="${read ? 'تمت القراءة' : 'أُرسلت'}">${read ? I.ticks : I.tick}</span>` : ''}</span>`;
      if (m.loc && Number.isFinite(m.loc.lat) && Number.isFinite(m.loc.lng)) {
        const url = `https://www.google.com/maps?q=${m.loc.lat.toFixed(6)},${m.loc.lng.toFixed(6)}`;
        return `${sep}<div class="msg msg--loc ${cls}">
          <span class="loc__icon" aria-hidden="true">${I.pin}</span>
          <div class="loc__main"><strong>الموقع</strong><a class="loc__open" href="${url}" target="_blank" rel="noopener">افتح في الخرائط</a></div>
          ${meta}
        </div>`;
      }
      if (m.voice) {
        const dur = Math.max(1, Math.min(MAX_SECS + 5, Number(m.dur) || 1));
        return `${sep}<div class="msg msg--voice ${cls}" data-mid="${esc(m.id || '')}" data-dur="${dur}">
          <button type="button" class="voice__play" data-voice-play aria-label="تشغيل الرسالة الصوتية">${I.play}</button>
          <div class="voice__main">
            <div class="voice__wave" dir="rtl">${waveHtml(m.wave)}</div>
            <div class="voice__foot"><span data-voice-time>${fmtDur(dur)}</span>${meta}</div>
          </div>
          <button type="button" class="voice__speed" data-voice-speed aria-label="سرعة التشغيل" hidden>1×</button>
        </div>`;
      }
      return `${sep}<div class="msg ${cls}"><p dir="auto">${esc(m.text)}<span class="msg__pad"></span></p>${meta}</div>`;
    }).join('');
  }

  /* ---------------- تشغيل الصوت ---------------- */

  const SPEEDS = [1, 1.5, 2];
  const P = { el: null, mid: '', speed: 1, loading: false, cache: new Map() };

  const findNode = (mid) => (typeof document === 'undefined' ? null
    : [...document.querySelectorAll('.msg--voice')].find((n) => n.dataset.mid === mid) || null);

  function paintNode(node) {
    const active = node.dataset.mid === P.mid;
    const dur = Number(node.dataset.dur) || 1;
    const playing = active && !!P.el && !P.el.paused;
    const time = active && P.el ? P.el.currentTime : 0;
    const ratio = active ? Math.min(1, time / dur) : 0;
    node.classList.toggle('is-active', active);
    node.classList.toggle('is-loading', active && P.loading);
    node.querySelector('[data-voice-play]').innerHTML = playing ? I.pause : I.play;
    node.querySelector('[data-voice-play]').setAttribute('aria-label', playing ? 'إيقاف مؤقت' : 'تشغيل الرسالة الصوتية');
    const bars = node.querySelectorAll('.voice__wave i');
    const on = Math.round(ratio * bars.length);
    bars.forEach((b, i) => b.classList.toggle('is-on', i < on));
    node.querySelector('[data-voice-time]').textContent = fmtDur(active && time > 0 ? time : dur);
    const speed = node.querySelector('[data-voice-speed]');
    speed.hidden = !active;
    speed.textContent = `${P.speed}×`;
  }

  function paintCurrent() {
    const node = P.mid ? findNode(P.mid) : null;
    if (node) paintNode(node);
  }

  function stopAudio() {
    const node = P.mid ? findNode(P.mid) : null;
    if (P.el) { P.el.pause(); P.el.removeAttribute('src'); P.el.load(); }
    P.el = null; P.mid = ''; P.loading = false;
    if (node) paintNode(node);
  }

  function begin(src, mid) {
    const el = new Audio(src);
    P.el = el;
    el.playbackRate = P.speed;
    el.addEventListener('timeupdate', paintCurrent);
    el.addEventListener('play', paintCurrent);
    el.addEventListener('pause', paintCurrent);
    el.addEventListener('ended', () => { if (P.el === el) stopAudio(); });
    el.play().catch((err) => {
      // بعض الهواتف تمنع التشغيل بعد انتظار التحميل؛ الصوت صار محفوظاً فالضغطة الثانية تعمل فوراً
      if (P.el === el) stopAudio();
      if (err && err.name !== 'AbortError') toast('اضغط تشغيل مرة ثانية');
    });
    P.mid = mid;
    paintCurrent();
  }

  async function togglePlay(node) {
    const mid = node.dataset.mid;
    if (!mid) return;
    if (P.mid === mid && P.el) {
      if (P.el.paused) P.el.play().catch(() => {}); else P.el.pause();
      return;
    }
    stopAudio();
    const cached = P.cache.get(mid);
    if (cached) { begin(cached, mid); return; }
    P.mid = mid; P.loading = true; paintNode(node);
    let src = '';
    try { src = await DK.chatUi.source(mid); } catch (err) { console.error(err); }
    if (P.mid !== mid) return; // ضغط على رسالة أخرى أثناء التحميل
    P.loading = false;
    if (!src) { P.mid = ''; paintNode(node); toast('تعذّر تحميل الرسالة الصوتية'); return; }
    P.cache.set(mid, src);
    begin(src, mid);
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('click', (e) => {
      const t = e.target;
      if (!t || !t.closest) return;
      const play = t.closest('[data-voice-play]');
      const speed = t.closest('[data-voice-speed]');
      if (play) togglePlay(play.closest('.msg--voice'));
      else if (speed) {
        P.speed = SPEEDS[(SPEEDS.indexOf(P.speed) + 1) % SPEEDS.length];
        if (P.el) P.el.playbackRate = P.speed;
        paintCurrent();
      }
    });
  }

  /* ---------------- التسجيل ---------------- */

  const REC_TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'];

  const canRecord = () => typeof navigator !== 'undefined' && !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
    && typeof MediaRecorder !== 'undefined' && window.isSecureContext !== false;

  function toWave(peaks) {
    if (!peaks.length) return '3'.repeat(BARS);
    const out = [];
    for (let i = 0; i < BARS; i += 1) {
      const from = Math.floor((i * peaks.length) / BARS);
      const to = Math.max(from + 1, Math.floor(((i + 1) * peaks.length) / BARS));
      out.push(Math.max(...peaks.slice(from, to)));
    }
    const top = Math.max(0.25, ...out);
    return out.map((v) => Math.min(9, Math.round((v / top) * 9))).join('');
  }

  function blobToDataUri(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        let data = String(reader.result || '');
        if (!data.startsWith('data:audio/')) data = `data:audio/webm;base64,${data.split(',')[1] || ''}`;
        resolve(data);
      };
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    });
  }

  /* يبدأ التسجيل ويعيد {finish, cancel}. onTick(ثواني) و onLevel(0..1) و onLimit() للواجهة */
  async function startRecording({ onTick, onLevel, onLimit }) {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const type = REC_TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    let rec;
    try { rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24000 }); } catch (err) { rec = new MediaRecorder(stream); }
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };

    let ctx = null;
    let analyser = null;
    let samples = null;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      ctx = new AC();
      analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      ctx.createMediaStreamSource(stream).connect(analyser);
      samples = new Uint8Array(analyser.fftSize);
    } catch (err) { analyser = null; }

    const peaks = [];
    const t0 = Date.now();
    let limited = false;
    const timer = setInterval(() => {
      let peak = 0.3 + Math.random() * 0.3;
      if (analyser) {
        analyser.getByteTimeDomainData(samples);
        let top = 0;
        for (let i = 0; i < samples.length; i += 1) top = Math.max(top, Math.abs(samples[i] - 128));
        peak = Math.min(1, top / 60);
      }
      peaks.push(peak);
      onLevel(peak);
      const ms = Date.now() - t0;
      onTick(Math.floor(ms / 1000));
      if (ms >= MAX_SECS * 1000 && !limited) { limited = true; onLimit(); }
    }, 100);

    const cleanup = () => {
      clearInterval(timer);
      stream.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.close) ctx.close().catch(() => {});
    };
    rec.start();

    return {
      finish: () => new Promise((resolve) => {
        const ms = Date.now() - t0;
        rec.onstop = () => {
          cleanup();
          resolve({ blob: new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' }), ms, wave: toWave(peaks) });
        };
        if (rec.state !== 'inactive') rec.stop(); else rec.onstop();
      }),
      cancel: () => { rec.onstop = null; try { if (rec.state !== 'inactive') rec.stop(); } catch (err) { /* تجاهل */ } cleanup(); },
    };
  }

  /* ---------------- شريط الكتابة ---------------- */

  /* before: HTML إضافي فوق الشريط (مثل خانة الاسم). */
  function composer({ id = '', placeholder = 'اكتب رسالة', label = 'رسالتك', before = '', location = false } = {}) {
    return `
      <form class="composer" ${id ? `id="${esc(id)}"` : ''} novalidate>
        ${before}
        <p class="error" data-error role="alert"></p>
        <div class="composer__bar">
          <div class="composer__field">
            <textarea name="text" rows="1" maxlength="${MAX}" placeholder="${esc(placeholder)}" aria-label="${esc(label)}"></textarea>
            <div class="composer__rec">
              <button type="button" class="composer__trash" data-rec-cancel aria-label="إلغاء التسجيل">${I.trash}</button>
              <span class="composer__dot" aria-hidden="true"></span>
              <span class="composer__timer" data-rec-timer>0:00</span>
              <span class="composer__live" data-rec-live aria-hidden="true">${'<i></i>'.repeat(24)}</span>
            </div>
          </div>
          ${location ? `<button type="button" class="composer__btn composer__btn--loc" data-loc aria-label="أرسل موقعي للإدارة" title="أرسل موقعي">${I.pin}</button>` : ''}
          <button type="button" class="composer__btn" data-mic aria-label="تسجيل رسالة صوتية">${I.mic}</button>
          <button type="submit" class="composer__btn" data-send aria-label="إرسال">${I.send}</button>
        </div>
      </form>`;
  }

  /*
   * يربط الشريط بالأحداث. handlers: { sendText(text), sendVoice({data, dur, wave}) } ترجعان Promise،
   * وإن فشلتا يُعاد النص لصاحبه ويظهر خطأ. onError(msg) اختياري.
   */
  function bindComposer(form, handlers) {
    const text = form.elements.text;
    const errorBox = form.querySelector('[data-error]');
    const timerBox = form.querySelector('[data-rec-timer]');
    const live = [...form.querySelectorAll('[data-rec-live] i')];
    const levels = Array(live.length).fill(0);
    let recorder = null;
    let busy = false;

    const say = (msg) => { errorBox.textContent = msg || ''; };
    const fit = () => { text.style.height = 'auto'; text.style.height = `${Math.min(text.scrollHeight, 130)}px`; };
    const sync = () => {
      form.classList.toggle('has-text', text.value.trim().length > 0);
      form.classList.toggle('no-voice', !canRecord());
    };
    sync();

    text.addEventListener('input', () => { fit(); sync(); say(''); });
    // على الكمبيوتر: Enter يرسل وShift+Enter سطر جديد. على الهاتف Enter سطر جديد.
    text.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(pointer: fine)').matches) {
        e.preventDefault();
        form.requestSubmit();
      }
    });

    const endRecUi = () => {
      recorder = null;
      form.classList.remove('is-rec');
      levels.fill(0);
      live.forEach((b) => { b.style.height = ''; });
      timerBox.textContent = '0:00';
    };

    async function finishVoice() {
      const rec = recorder;
      if (!rec || busy) return;
      busy = true;
      try {
        const { blob, ms, wave } = await rec.finish();
        endRecUi();
        if (ms < MIN_MS || !blob.size) { say('التسجيل قصير جداً.'); return; }
        const data = await blobToDataUri(blob);
        if (data.length > MAX_AUDIO) { say('التسجيل كبير، سجّل رسالة أقصر.'); return; }
        await handlers.sendVoice({ data, dur: Math.min(MAX_SECS + 1, Math.max(1, Math.round(ms / 1000))), wave });
      } catch (err) {
        console.error(err);
        endRecUi();
        say('تعذّر إرسال الرسالة الصوتية. تأكد من الإنترنت وحاول مرة أخرى.');
      } finally { busy = false; }
    }

    form.querySelector('[data-mic]').addEventListener('click', async () => {
      if (recorder || busy) return;
      say('');
      if (navigator.onLine === false) { say('لا يوجد اتصال بالإنترنت.'); return; }
      busy = true;
      try {
        recorder = await startRecording({
          onTick: (s) => {
            if (!form.isConnected) { recorder.cancel(); endRecUi(); return; }
            timerBox.textContent = fmtDur(s);
          },
          onLevel: (v) => {
            levels.push(v); levels.shift();
            live.forEach((b, i) => { b.style.height = `${12 + levels[i] * 88}%`; });
          },
          onLimit: () => { busy = false; finishVoice(); },
        });
        form.classList.add('is-rec');
      } catch (err) {
        console.warn(err);
        recorder = null;
        say(err && err.name === 'NotAllowedError' ? 'اسمح للموقع باستخدام المايكروفون من إعدادات المتصفح ثم حاول مرة أخرى.' : 'تعذّر تشغيل المايكروفون على هذا الجهاز.');
      } finally { busy = false; }
    });

    const locBtn = form.querySelector('[data-loc]');
    if (locBtn) {
      locBtn.addEventListener('click', () => {
        if (busy || recorder) return;
        if (!navigator.geolocation) { say('جهازك لا يدعم تحديد الموقع.'); return; }
        if (navigator.onLine === false) { say('لا يوجد اتصال بالإنترنت.'); return; }
        busy = true;
        locBtn.disabled = true;
        say('جاري تحديد موقعك…');
        navigator.geolocation.getCurrentPosition(async (pos) => {
          try {
            const r = (n) => Math.round(n * 1e6) / 1e6;
            await handlers.sendLocation({ lat: r(pos.coords.latitude), lng: r(pos.coords.longitude) });
            say('');
          } catch (err) {
            console.error(err);
            say('تعذّر إرسال الموقع. تأكد من الإنترنت وحاول مرة أخرى.');
          } finally { busy = false; locBtn.disabled = false; }
        }, (err) => {
          busy = false;
          locBtn.disabled = false;
          say(err && err.code === 1 ? 'اسمح للموقع بمعرفة موقعك من إعدادات المتصفح ثم حاول مرة أخرى.' : 'ما قدرنا نحدد موقعك. فعّل الـ GPS وحاول مرة أخرى.');
        }, { enableHighAccuracy: true, timeout: 20000, maximumAge: 30000 });
      });
    }

    form.querySelector('[data-rec-cancel]').addEventListener('click', () => {
      if (recorder) { recorder.cancel(); endRecUi(); }
    });

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (recorder) { finishVoice(); return; }
      const value = DK.chatUi.clean(text.value);
      if (!value) return;
      if (navigator.onLine === false) { say('لا يوجد اتصال بالإنترنت.'); return; }
      say('');
      text.value = '';
      fit(); sync();
      text.focus();
      // الرسالة تظهر فوراً من ذاكرة الجهاز، وإن فشل الإرسال نعيد النص لصاحبه
      Promise.resolve(handlers.sendText(value)).catch((err) => {
        console.error(err);
        say('تعذّر إرسال الرسالة. تأكد من الإنترنت وحاول مرة أخرى.');
        if (!text.value) { text.value = value; fit(); sync(); }
      });
    });
  }

  DK.chatUi = {
    MAX,
    MAX_SECS,
    MAX_AUDIO,
    icons: I,

    /* يوحّد الأسطر ويحذف الفراغات الزائدة ويقصّ النص على الحد المسموح */
    clean(text) {
      return String(text || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, MAX);
    },

    dayLabel,
    fmtDur,
    bubbles,
    composer,
    bindComposer,
    canRecord,

    /* تُضبط من الصفحة: (messageId) => Promise<data URI للصوت> */
    source: () => Promise.resolve(''),
    /* بعد وضع الفقاعات في الصفحة: يعيد حالة التشغيل الجارية إن وُجدت */
    restore() { if (P.mid && !findNode(P.mid)) stopAudio(); else paintCurrent(); },
    stopAudio,
  };
})(window.DK);
