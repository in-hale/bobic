import { h, p, rich, icon, pageHead } from '../ui.js';
import * as sync from '../sync.js';
import { Camera, Viewer, camPrefs, saveCamPrefs, videoInputs, cameraSupported } from '../cam.js';

// Один сеанс на всё приложение: экран может перерисоваться, а трансляция продолжается.
let viewer = null; // этот телефон смотрит
let camera = null; // это устройство снимает
let soundOn = false;

const path = () => location.hash.replace(/^#/, '').split('?')[0];

// Ушли с экрана — перестаём смотреть. Камера тоже выключается: чтобы никогда не снимала незаметно.
window.addEventListener('hashchange', () => {
  if (path() !== '/camera' && viewer) { viewer.stop(); viewer = null; }
  if (path() !== '/camera/send' && camera) { camera.stop(); camera = null; }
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
  const tabs = [['#/camera', 'Смотреть', 'watch'], ['#/camera/send', 'Снимать', 'send']];
  return h('nav.seg', null, tabs.map(([href, label, key]) => h('a' + (key === active ? '.on' : ''), { href }, label)));
}

function needFamily() {
  return h('div.card', null,
    h('h3', null, 'Сначала — семья'),
    p('Камера работает только между устройствами вашей семьи. Подключите это устройство в «Семья и синхронизация» — так же, как второй телефон.', 'small'),
    h('a.btn.block', { href: '#/family' }, icon('users'), 'Семья и синхронизация'),
  );
}

export function cameraView(mode) {
  const send = mode === 'send';
  const root = h('div');
  root.append(pageHead('Камера', { back: '#/today' }));
  root.append(seg(send ? 'send' : 'watch'));
  if (!cameraSupported()) {
    root.append(h('div.card.warn', null, p('Этот браузер не умеет работать с видео. Откройте приложение в свежем Safari или Chrome.', 'small')));
    return root;
  }
  if (!sync.status().family) { root.append(needFamily()); return root; }
  root.append(send ? sendPanel() : watchPanel());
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
  const paintSound = () => soundBtn.replaceChildren(icon(soundOn ? 'sound' : 'mute'), soundOn ? 'Звук включён' : 'Включить звук');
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
  };
  viewer.start();
  viewer.onChange(viewer);

  return h('div', null,
    box,
    actions,
    offHelp,
    p('Видео идёт напрямую с камеры на телефон, зашифровано и нигде не записывается. В мобильной сети уходит примерно 5 МБ в минуту. Свернули приложение или ушли с этого экрана — трансляция для вас остановится.', 'note'),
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
  const tips = h('div.card', null,
    h('h3', null, 'Чтобы камера работала, пока вас нет'),
    h('ul.dots.small', null,
      h('li', null, rich('Ноутбук — **на зарядке**, крышка **открыта**. Яркость экрана можно убавить до минимума.')),
      h('li', null, rich('Эта вкладка открыта и на переднем плане — тогда приложение не даёт ноутбуку уснуть.')),
      h('li', null, rich('Направьте камеру на манеж и лежанку. Микрофон тоже работает — слышно, если он скулит.')),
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
      );
    }
    if (painted === key) return;
    painted = key;
    if (st === 'on') {
      out.replaceChildren(
        h('div.cam-box.on', null, preview, h('span.cam-live', null, 'В эфире')),
        status,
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
      st === 'replaced' ? h('div.card.warn', null, p('Камеру включили на другом устройстве, поэтому здесь она выключилась.', 'small')) : null,
      st === 'error' ? h('div.card.danger', null, p(errorText(camera.error), 'small')) : null,
      st === 'off' || st === 'replaced' || st === 'error' ? h('div.card', null,
        h('h3', null, 'Это устройство — камера'),
        p('Включите здесь камеру, и на телефонах семьи в «Камера» → «Смотреть» появится видео со звуком. Видео идёт напрямую на ваши телефоны, зашифровано и нигде не записывается.', 'small'),
      ) : null,
      deviceField,
      h('button.btn.block', { type: 'button', onclick: start }, icon('camera'), st === 'replaced' ? 'Включить здесь' : 'Включить камеру'),
      tips,
    );
    fillDevices();
  }

  function bindCamera() {
    camera.onChange = () => { if (out.isConnected || !painted) paint(); };
  }

  if (camera) bindCamera();
  // Камера работала до перезагрузки страницы (например, вышло обновление) — включаем снова сама
  else if (camPrefs().on) start();
  paint();
  return out;
}
