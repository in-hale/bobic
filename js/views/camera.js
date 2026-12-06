import { h, p, rich, icon, pageHead, toast } from '../ui.js';
import * as D from '../dates.js';
import * as sync from '../sync.js';
import { Camera, Viewer, camPrefs, saveCamPrefs, videoInputs, cameraSupported } from '../cam.js';

// Один сеанс на всё приложение: экран может перерисоваться, а трансляция продолжается.
let viewer = null; // этот телефон смотрит
let camera = null; // это устройство снимает
let soundOn = false;

const path = () => location.hash.replace(/^#/, '').split('?')[0];

// Ушли с экрана — перестаём смотреть. Ушли из раздела «Камера» совсем — камера тоже выключается,
// чтобы никогда не снимала незаметно. Заглянуть в дневник на том же ноутбуке можно, камера не выключится.
window.addEventListener('hashchange', () => {
  if (path() !== '/camera' && viewer) { viewer.stop(); viewer = null; }
  if (!path().startsWith('/camera') && camera) { camera.stop(); camera = null; }
});
// Свернули приложение на телефоне — через 15 секунд трансляция для него встаёт на паузу,
// вернулись — снова подключаемся. Короткие переключения видео не прерывают.
let pauseTimer = null;
document.addEventListener('visibilitychange', () => {
  clearTimeout(pauseTimer);
  if (!viewer) return;
  if (document.visibilityState === 'hidden') pauseTimer = setTimeout(() => viewer?.stop(), 15000);
  else viewer.start();
});

function seg(active) {
  const tabs = [['#/camera', 'Смотреть', 'watch'], ['#/camera/diary', 'Дневник', 'diary'], ['#/camera/send', 'Снимать', 'send']];
  return h('nav.seg', null, tabs.map(([href, label, key]) => h('a' + (key === active ? '.on' : ''), { href }, label)));
}

function needFamily() {
  return h('div.card', null,
    h('h3', null, 'Сначала — семья'),
    p('Камера работает только между устройствами вашей семьи. Подключите это устройство в «Семья и синхронизация» — так же, как второй телефон.', 'small'),
    h('a.btn.block', { href: '#/family' }, icon('users'), 'Семья и синхронизация'),
  );
}

export function cameraView(mode = 'watch') {
  const root = h('div');
  root.append(pageHead('Камера', { back: '#/today' }));
  root.append(seg(mode));
  if (!sync.status().family) { root.append(needFamily()); return root; }
  if (mode === 'diary') { root.append(diaryPanel()); return root; }
  if (!cameraSupported()) {
    root.append(h('div.card.warn', null, p('Этот браузер не умеет работать с видео. Откройте приложение в свежем Safari или Chrome.', 'small')));
    return root;
  }
  root.append(mode === 'send' ? sendPanel() : watchPanel());
  return root;
}

// ---------- Смотреть ----------
const WATCH_TEXT = {
  waiting: 'Подключаюсь…',
  off: 'Камера выключена',
  connecting: 'Соединяюсь с камерой…',
  unstable: 'Связь прерывается…',
  failed: 'Не получилось соединиться. Пробую ещё раз…',
};

function watchPanel() {
  const video = h('video', { autoplay: true, playsinline: true });
  video.muted = !soundOn;
  video.playsInline = true;
  const overlay = h('div.cam-overlay');
  const box = h('div.cam-box', null, video, overlay, h('span.cam-live', null, 'В эфире'));
  const soundBtn = h('button.btn.secondary.small', { type: 'button' });
  const fullBtn = h('button.btn.secondary.small', { type: 'button' }, icon('expand'), 'На весь экран');
  // Обратная связь: удерживаете кнопку — ваш голос звучит из динамиков ноутбука.
  // Пока говорите, звук с камеры у вас приглушён — иначе вы услышите собственное эхо.
  const talkBtn = h('button.talk-btn', { type: 'button' });
  const paintTalk = (on) => talkBtn.replaceChildren(icon('mic'), on ? 'Говорите… отпустите, чтобы закончить' : 'Удерживайте и говорите');
  let held = false, unmuteTimer = null;
  const talkStart = (e) => {
    e.preventDefault();
    if (held || !viewer?.canTalk) return;
    held = true;
    clearTimeout(unmuteTimer);
    talkBtn.classList.add('on');
    paintTalk(true);
    video.muted = true;
    viewer.talk(true).then((ok) => {
      if (ok || !held) return;
      talkStop();
      if (viewer?.micError) toast('Нет доступа к микрофону. Разрешите его в настройках и попробуйте ещё раз.');
    });
  };
  const talkStop = () => {
    if (!held) return;
    held = false;
    talkBtn.classList.remove('on');
    paintTalk(false);
    viewer?.talk(false);
    // свой голос ещё доигрывает в ноутбуке — включаем звук камеры чуть позже
    unmuteTimer = setTimeout(() => { if (!held) video.muted = !soundOn; }, 700);
  };
  talkBtn.addEventListener('pointerdown', talkStart);
  ['pointerup', 'pointercancel', 'pointerleave'].forEach((ev) => talkBtn.addEventListener(ev, talkStop));
  talkBtn.addEventListener('contextmenu', (e) => e.preventDefault());
  paintTalk(false);
  const talkHint = p('Голос звучит из динамиков ноутбука. Говорите спокойно и коротко. Не отвечайте голосом на скулёж — так он научится скулить, чтобы вас позвать.', 'tiny muted');
  const talkOff = p('Голос с телефонов выключен на ноутбуке с камерой.', 'tiny muted');
  const talkBox = h('div.talk', null, talkBtn, talkHint, talkOff);
  const actions = h('div.cam-actions', null, soundBtn, fullBtn);
  const offHelp = h('div.card', null,
    h('h3', null, 'Как включить камеру'),
    h('ol.steps.small', null,
      h('li', null, rich('На ноутбуке с веб-камерой откройте Бобица в браузере (Chrome или Safari).')),
      h('li', null, rich('**Камера** → вкладка **«Снимать»** → «Включить камеру».')),
      h('li', null, rich('Видео появится здесь само.')),
    ),
  );

  const play = () => video.play().catch(() => {
    // iPhone не даёт включать звук без нажатия — тогда показываем без звука
    if (!video.muted) { video.muted = true; soundOn = false; paintSound(); video.play().catch(() => {}); }
  });
  const paintSound = () => {
    const shared = viewer ? viewer.caps.audio : true;
    soundBtn.disabled = !shared;
    soundBtn.replaceChildren(icon(soundOn && shared ? 'sound' : 'mute'), !shared ? 'Без звука' : soundOn ? 'Звук включён' : 'Включить звук');
  };
  soundBtn.addEventListener('click', () => { soundOn = !soundOn; video.muted = !soundOn; paintSound(); play(); });
  fullBtn.addEventListener('click', () => {
    if (video.requestFullscreen) video.requestFullscreen().catch(() => video.webkitEnterFullscreen?.());
    else video.webkitEnterFullscreen?.();
  });
  paintSound();

  if (!viewer) viewer = new Viewer();
  viewer.onChange = (v) => {
    const phase = v.phase;
    if (video.srcObject !== v.stream) { video.srcObject = v.stream; if (v.stream) play(); }
    box.classList.toggle('on', phase === 'live');
    overlay.replaceChildren(phase === 'live' ? '' : h('div', null, h('div.cam-spin' + (phase === 'off' ? '.off' : '')), WATCH_TEXT[phase] || ''));
    offHelp.hidden = phase !== 'off';
    actions.hidden = phase !== 'live';
    // Говорить можно, если связь есть и хозяин камеры разрешил; если запретил — объясняем почему кнопки нет
    const live = phase === 'live' && Boolean(v.voice);
    talkBox.hidden = !live;
    talkBtn.hidden = talkHint.hidden = !v.canTalk;
    talkOff.hidden = !live || v.caps.talk;
    if (!v.canTalk && held) talkStop();
    paintSound();
  };
  viewer.start();
  viewer.onChange(viewer);

  return h('div', null,
    box,
    actions,
    talkBox,
    offHelp,
    p('Видео идёт напрямую с камеры на телефон, зашифровано и не записывается. Звуки, пока камера включена, сохраняются короткими записями в «Дневник». В мобильной сети видео — примерно 5 МБ в минуту. Свернули приложение или ушли с этого экрана — трансляция для вас остановится.', 'note'),
  );
}

// ---------- Снимать ----------
function errorText(e) {
  switch (e?.name) {
    case 'NotAllowedError': return 'Браузер не дал доступ к камере. Нажмите на значок слева от адреса сайта, разрешите камеру и микрофон и попробуйте ещё раз.';
    case 'NotFoundError': case 'OverconstrainedError': return 'Камера не найдена. Проверьте, что она подключена.';
    case 'NotReadableError': return 'Камера занята другой программой (Zoom, FaceTime, Photo Booth). Закройте её и попробуйте ещё раз.';
    case 'Ended': return 'Камера отключилась. Проверьте кабель и включите снова.';
    default: return 'Не получилось включить камеру' + (e?.message ? ': ' + e.message : '.');
  }
}

function sendPanel() {
  const out = h('div');
  const preview = h('video', { autoplay: true, playsinline: true });
  preview.muted = true;
  preview.playsInline = true;
  const select = h('select');
  const status = h('div.cam-status');
  let painted = null;

  const fillDevices = async () => {
    const list = await videoInputs();
    const cur = camera?.stream?.getVideoTracks()[0]?.getSettings().deviceId || camPrefs().device;
    select.replaceChildren(...list.map((d, i) => h('option', { value: d.deviceId, selected: d.deviceId === cur }, d.label || `Камера ${i + 1}`)));
    select.parentElement.hidden = list.length < 2 || !list[0].label;
  };
  select.addEventListener('change', () => { saveCamPrefs({ device: select.value }); camera?.start(select.value); });
  const deviceField = h('label.field', null, h('span', null, 'Какая камера'), select);

  const start = () => { if (!camera) camera = new Camera(); bindCamera(); camera.start(); };

  // Что ноутбук разрешает телефонам. Работает и до включения камеры — тогда просто запоминается
  const toggleRow = (title, desc, get, set) => {
    const input = h('input', { type: 'checkbox', role: 'switch' });
    input.checked = get();
    input.addEventListener('change', () => set(input.checked));
    return h('label.toggle-row', null, h('div.grow', null, h('div.toggle-title', null, title), h('div.tiny.muted', null, desc)), input);
  };
  const hostSettings = h('div.card.host', null,
    toggleRow('Звук с ноутбука', 'Телефоны слышат комнату, звуки пишутся в «Дневник». Выключите — будет видео без звука и без записей.',
      () => camPrefs().share !== false, (on) => { if (camera?.state === 'on') camera.setShareAudio(on); else saveCamPrefs({ share: on }); }),
    toggleRow('Голос с телефонов', 'С телефона можно что-то сказать — голос прозвучит из динамиков ноутбука.',
      () => camPrefs().talk !== false, (on) => { if (camera?.state === 'on') camera.setAllowTalk(on); else saveCamPrefs({ talk: on }); }),
  );
  const tips = h('div.card', null,
    h('h3', null, 'Чтобы камера работала, пока вас нет'),
    h('ul.dots.small', null,
      h('li', null, rich('Ноутбук — **на зарядке**, крышка **открыта**. Яркость экрана можно убавить до минимума.')),
      h('li', null, rich('Эта вкладка открыта и на переднем плане — тогда приложение не даёт ноутбуку уснуть.')),
      h('li', null, rich('Направьте камеру на манеж и лежанку. Микрофон тоже работает: каждый заметный звук сохраняется в «Дневник».')),
      h('li', null, rich('Включите **динамики ноутбука**: с телефона можно что-то сказать, голос прозвучит отсюда.')),
      h('li', null, rich('Камера может быть только одна: если включить её на другом устройстве, здесь она выключится.')),
    ),
  );

  function paint() {
    const st = camera?.state || 'off';
    const key = st + (st === 'on' ? '' : ':' + (camera?.error?.name || ''));
    if (st === 'on') {
      if (preview.srcObject !== camera.stream) preview.srcObject = camera.stream;
      const n = camera.watching;
      status.replaceChildren(
        h('span.sync-dot' + (camera.link ? '' : '.wait')),
        camera.link ? (n ? `Камера работает · смотрят: ${n}` : 'Камера работает · пока никто не смотрит') : 'Камера работает, связь с сервером восстанавливается…',
        camera.talkingNow ? h('span.talk-now', null, icon('mic'), 'говорят с телефона') : '',
      );
    }
    if (painted === key) return;
    painted = key;
    if (st === 'on') {
      out.replaceChildren(
        h('div.cam-box.on', null, preview, h('span.cam-live', null, 'В эфире')),
        status,
        soundBox,
        hostSettings,
        deviceField,
        h('button.btn.block.secondary', { type: 'button', onclick: () => { camera.stop(); } }, icon('stop'), 'Выключить камеру'),
        tips,
      );
      fillDevices();
      return;
    }
    if (st === 'starting') {
      out.replaceChildren(h('div.cam-box', null, h('div.cam-overlay', null, h('div', null, h('div.cam-spin'), 'Включаю камеру…'))));
      return;
    }
    out.replaceChildren(
      st === 'replaced' ? h('div.card.warn', null, p('Камеру включили на другом устройстве, поэтому здесь она выключилась.', 'small')) : '',
      st === 'error' ? h('div.card.danger', null, p(errorText(camera.error), 'small')) : '',
      st === 'off' || st === 'replaced' || st === 'error' ? h('div.card', null,
        h('h3', null, 'Это устройство — камера'),
        p('Включите здесь камеру, и на телефонах семьи в «Камера» → «Смотреть» появится видео со звуком. Видео идёт напрямую на ваши телефоны и не записывается. Звуки громче фона сохраняются короткими записями в «Дневник» — их можно послушать и отметить, что это было.', 'small'),
      ) : '',
      hostSettings,
      deviceField,
      h('button.btn.block', { type: 'button', onclick: start }, icon('camera'), st === 'replaced' ? 'Включить здесь' : 'Включить камеру'),
      tips,
    );
    fillDevices();
  }

  // Звук: индикатор громкости и сколько звуков уже сохранено
  const meterFill = h('i');
  const soundLine = h('div.tiny.muted');
  const soundWarn = h('div');
  const mark = h('span.meter-mark');
  const sensBox = h('div.sens');
  const SENS = [['high', 'Высокая', 'и тихие шорохи'], ['medium', 'Средняя', 'заметные звуки'], ['low', 'Низкая', 'только громкие']];
  const paintSens = () => {
    const cur = camPrefs().sens;
    sensBox.replaceChildren(h('span.sens-label', null, 'Чувствительность'), h('div.sens-seg', null, SENS.map(([k, label, hint]) =>
      h('button' + (k === cur ? '.on' : ''), { type: 'button', title: hint, onclick: () => { camera?.setSensitivity(k); if (!camera) saveCamPrefs({ sens: k }); paintSens(); } }, label))));
  };
  paintSens();
  const soundBox = h('div.card.snd-live', null,
    h('div.snd-live-top', null, icon('mic'), h('div.grow', null, h('div', { style: { fontWeight: 650 } }, 'Звуки'), soundLine)),
    h('div.meter', null, meterFill, mark),
    sensBox,
    soundWarn,
  );
  const paintSound = () => {
    if (!camera || camera.state !== 'on') return;
    const n = camera.sounds;
    const last = camera.lastSound ? ` · последний ${agoText(camera.lastSound)}` : '';
    soundBox.classList.toggle('off', !camera.shareAudio);
    soundLine.textContent = !camera.shareAudio ? 'Звуком не делимся: на телефонах видео без звука, дневник не пишется' : camera.listening === 'none' ? 'Микрофон не найден — звуки не записываются' : n ? `Сохранено ${D.pl(n, 'звук', 'звука', 'звуков')}${last}` : 'Пока тихо. Полоска — громкость; звук громче отметки сохранится';
    // Перерисовываем подсказки только когда что-то поменялось — иначе кнопки пересоздаются 5 раз в секунду
    const warnKey = [camera.listening, camera.voiceBlocked, camera.talkingNow].join();
    if (soundWarn.dataset.key === warnKey) return;
    soundWarn.dataset.key = warnKey;
    soundWarn.replaceChildren(
      camera.listening === 'suspended'
        ? h('button.btn.small.block', { type: 'button', style: { marginTop: '10px' }, onclick: () => camera.audio?.resume() }, 'Включить запись звуков')
        : '',
      camera.voiceBlocked
        ? h('button.btn.small.block', { type: 'button', style: { marginTop: '10px' }, onclick: () => camera.unblockVoice() }, 'Включить звук с телефонов')
        : '',
      camera.talkingNow ? p('Пока говорят с телефона, звуки в дневник не записываются.', 'tiny muted') : '',
    );
  };
  const meterTimer = setInterval(() => {
    if (!out.isConnected && painted) { clearInterval(meterTimer); return; }
    const lvl = camera?.state === 'on' ? camera.level : 0;
    const rise = camera?.rise ?? 15;
    meterFill.style.width = Math.max(0, Math.min(100, (lvl / 36) * 100)) + '%';
    meterFill.classList.toggle('hot', lvl > rise);
    mark.style.left = (rise / 36) * 100 + '%';
    paintSound();
  }, 200);

  function bindCamera() {
    camera.onChange = () => { if (out.isConnected || !painted) { paint(); paintSound(); } };
  }

  if (camera) bindCamera();
  // Камера работала до перезагрузки страницы (например, вышло обновление) — включаем снова сама
  else if (camPrefs().on) start();
  paint();
  return out;
}

// ---------- Дневник ----------
const LABELS = [['whine', 'Скулит'], ['bark', 'Лает'], ['howl', 'Воет'], ['play', 'Возится'], ['other', 'Не он']];
const LABEL_NAME = Object.fromEntries(LABELS);
const hm = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
const hms = (t) => new Date(t).toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
function dayText(t) {
  const d = new Date(t), today = new Date();
  const y = new Date(); y.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return 'Сегодня';
  if (d.toDateString() === y.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
}
function durText(ms) {
  if (ms < 10_000) return `${(Math.max(100, ms) / 1000).toLocaleString('ru-RU', { maximumFractionDigits: 1 })} с`;
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} с`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} мин`;
  return `${Math.floor(m / 60)} ч${m % 60 ? ` ${m % 60} мин` : ''}`;
}
function agoText(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'только что';
  if (s < 3600) return `${Math.round(s / 60)} мин назад`;
  return 'в ' + hm(t);
}
const familyUrl = (path) => `${sync.SYNC_URL}/f/${sync.status().family}/${path}`;

// Прослушивание: тихие записи усиливаем до нормальной громкости (до +30 дБ), иначе шорохи не слышно
let actx = null;
async function playClip(url, onEnd) {
  actx = actx || new (window.AudioContext || window.webkitAudioContext)();
  if (navigator.audioSession) navigator.audioSession.type = 'playback'; // iPhone: играть и при беззвучном режиме
  const resumed = actx.resume(); // в обработчике нажатия — иначе iPhone не даст звуку стартовать
  const data = await (await fetch(url)).arrayBuffer();
  await resumed;
  const buf = await actx.decodeAudioData(data);
  const ch = buf.getChannelData(0);
  let peak = 0;
  for (let i = 0; i < ch.length; i++) { const a = Math.abs(ch[i]); if (a > peak) peak = a; }
  const gain = actx.createGain();
  gain.gain.value = Math.min(0.9 / Math.max(peak, 1e-4), 31.6);
  const src = actx.createBufferSource();
  src.buffer = buf;
  src.connect(gain).connect(actx.destination);
  src.onended = onEnd;
  src.start();
  return src;
}

function diaryPanel() {
  const out = h('div', null, h('div.card.empty', null, 'Загружаю дневник…'));
  let playing = null; // { id, btn, src }
  const stopPlaying = () => {
    if (playing) { try { playing.src?.stop(); } catch { /* уже остановлена */ } playing.btn.replaceChildren(icon('play')); }
    playing = null;
  };

  async function load() {
    try {
      const r = await fetch(familyUrl('diary?days=14'), { cache: 'no-store' });
      if (!r.ok) throw new Error(r.status);
      render(await r.json());
    } catch {
      out.replaceChildren(h('div.card.warn', null,
        p('Не получилось загрузить дневник. Проверьте интернет.', 'small'),
        h('button.btn.small.secondary', { type: 'button', onclick: load }, 'Ещё раз'),
      ));
    }
  }

  let live = false;
  function render(data) {
    stopPlaying();
    const now = Date.now();
    live = Boolean(data.camera);
    const sessions = data.sessions.map((x) => ({ ...x, live: x.ended === null && data.camera, sounds: [] }))
      .map((x) => ({ ...x, end: x.ended ?? (x.live ? now : x.last) }));
    const loose = [];
    for (const snd of data.sounds) {
      const ses = sessions.find((x) => snd.t >= x.start - 2000 && snd.t <= x.end + 60_000);
      (ses ? ses.sounds : loose).push(snd);
    }
    out.replaceChildren(
      summary(data),
      ...sessions.map((x, i) => sessionCard(x, i === 0)),
      loose.length ? sessionCard({ start: loose.at(-1).t, end: loose[0].t, sounds: loose, loose: true }, !sessions.length) : '',
      !sessions.length && !loose.length ? h('div.card.empty', null, 'Пока пусто. Когда камера на ноутбуке включена, сюда попадает каждый заметный звук.') : '',
      p('Неразмеченные записи хранятся 30 дней, размеченные — пока вы их не удалите. Записи лежат на вашем сервере Cloudflare, слышат их только устройства семьи.', 'note'),
    );
  }

  function summary(data) {
    const n = Object.fromEntries(data.labels.map((l) => [l.label, l.n]));
    const unlabeled = data.sounds.filter((x) => !x.label && x.hasAudio).length;
    return h('div.card', null,
      h('h3', null, 'Что это было?'),
      p('Послушайте звуки и отметьте, что это. Когда наберётся примерно по 30 примеров каждого вида, научим приложение различать их само.', 'small'),
      h('div.label-sum', null, LABELS.map(([k, name]) => h('span.chip.static.l-' + k, null, `${name} ${n[k] || 0}`))),
      unlabeled ? p(`Ещё не размечено: ${unlabeled}`, 'tiny muted') : '',
    );
  }

  function sessionCard(x, open) {
    const total = x.sounds.reduce((a, s) => a + s.dur, 0);
    const span = Math.max(1, x.end - x.start);
    const title = x.loose ? 'Вне сеансов' : `${dayText(x.start)}, ${hm(x.start)} – ${x.live ? 'сейчас' : hm(x.end)}`;
    const stats = x.sounds.length ? `${D.pl(x.sounds.length, 'звук', 'звука', 'звуков')} · всего ${durText(total)}` : 'тихо — ни одного звука';
    const bar = h('div.tl-bar', null, x.sounds.map((s) => h('span.tl-mark' + (s.label ? '.l-' + s.label : ''), {
      style: { left: ((s.t - x.start) / span) * 100 + '%', width: `max(3px, ${(s.dur / span) * 100}%)` },
    })));
    const card = h('div.card.ses', null,
      h('div.ses-head', null,
        h('div.grow', null, h('div.ses-title', null, title), h('div.tiny.muted', null, (x.loose ? '' : durText(span) + ' · ') + stats)),
        x.live ? h('span.ses-live', null, 'идёт') : null,
      ),
      x.loose ? null : bar,
    );
    if (x.sounds.length) {
      const list = h('details', { open: open || null }, h('summary', null, `Звуки (${x.sounds.length})`), x.sounds.map(soundRow));
      card.append(list);
    }
    return card;
  }

  function soundRow(s) {
    const btn = h('button.snd-play', { type: 'button', disabled: !s.hasAudio, title: s.hasAudio ? 'Послушать' : 'Без записи: звуков было слишком много подряд' }, icon('play'));
    btn.addEventListener('click', () => {
      if (playing?.id === s.id) { stopPlaying(); return; }
      stopPlaying();
      const me = { id: s.id, btn, src: null };
      playing = me;
      btn.replaceChildren(icon('pause'));
      playClip(familyUrl(`sound/${s.id}.wav`), () => { if (playing === me) stopPlaying(); })
        .then((src) => { if (playing === me) me.src = src; else src.stop(); })
        .catch(() => { if (playing === me) stopPlaying(); toast('Не получилось включить запись'); });
    });
    const chips = h('div.chips');
    const paintChips = () => chips.replaceChildren(...LABELS.map(([k, name]) => h('button.chip' + (s.label === k ? '.on.l-' + k : ''), {
      type: 'button', onclick: () => setLabel(s, s.label === k ? null : k, paintChips),
    }, name)));
    paintChips();
    const row = h('div.snd', null,
      btn,
      h('div.grow', null,
        h('div.snd-meta', null, h('b', null, hms(s.t)), ` · ${durText(s.dur)}`, s.dur > 15_000 && s.hasAudio ? ' (в записи первые 15 с)' : '', s.over ? ` · громче фона на ${Math.round(s.over)} дБ` : ''),
        s.hasAudio ? chips : h('div.tiny.muted', null, 'без записи'),
      ),
      h('button.btn.ghost.small.snd-del', {
        type: 'button', 'aria-label': 'Удалить запись',
        onclick: async () => {
          if (!confirm('Удалить эту запись?')) return;
          try { await fetch(familyUrl(`sound/${s.id}`), { method: 'DELETE' }); row.remove(); } catch { toast('Не получилось удалить'); }
        },
      }, icon('trash')),
    );
    return row;
  }

  async function setLabel(s, label, repaint) {
    const prev = s.label;
    s.label = label;
    repaint();
    try {
      const r = await fetch(familyUrl(`sound/${s.id}/label`), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ label }) });
      if (!r.ok) throw new Error();
    } catch {
      s.label = prev;
      repaint();
      toast('Не сохранилось — проверьте интернет');
    }
  }

  // Обновляем, когда возвращаются в приложение, и раз в минуту, пока идёт сеанс
  const refresh = () => { if (!out.isConnected) { document.removeEventListener('visibilitychange', onVis); clearInterval(timer); return; } if (!playing) load(); };
  const onVis = () => { if (document.visibilityState === 'visible') refresh(); };
  document.addEventListener('visibilitychange', onVis);
  const timer = setInterval(() => { if (live && document.visibilityState === 'visible') refresh(); }, 60_000);
  load();
  return out;
}
