(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const experience = $('experience');
  const action = $('main-action');
  const settings = $('settings');
  const settingsToggle = $('settings-toggle');
  const timeline = window.MistTimeline.createTimeline();
  let scene;
  let currentState;
  let ready = false;
  let toastTimeout;

  const refreshIcons = () => { if (window.lucide) window.lucide.createIcons(); };
  function setIcon(element, name) {
    const icon = document.createElement('i');
    icon.setAttribute('data-lucide', name);
    icon.setAttribute('aria-hidden', 'true');
    element.replaceChildren(icon);
    refreshIcons();
  }
  function renderState(snapshot) {
    $('phase-progress').style.width = `${snapshot.mist * 100}%`;
    if (snapshot.state === currentState) return;
    currentState = snapshot.state;
    experience.dataset.state = currentState;
    const labels = {
      closed: ['已收纳', '打开盒子', 'package-open'],
      opening: ['雾气正在浮出', '收纳雾气', 'archive'],
      open: ['雾气漫游中', '收纳雾气', 'archive'],
      collecting: ['正在收回盒内', '正在收纳', 'arrow-down-to-line'],
      closing: ['正在合上盒盖', '正在合盖', 'package']
    };
    const [status, label, icon] = labels[currentState];
    $('status-text').textContent = status;
    $('action-label').textContent = label;
    setIcon($('action-icon'), icon);
    action.disabled = !ready || currentState === 'collecting' || currentState === 'closing';
    action.setAttribute('aria-busy', String(currentState === 'collecting' || currentState === 'closing'));
  }
  function fail(error) {
    ready = false;
    $('loading').hidden = true;
    $('error').hidden = false;
    $('error-detail').textContent = error.message || '请使用支持 WebGL 的浏览器，并开启硬件加速后重新打开。';
    action.disabled = true;
    $('reset-view').disabled = true;
    $('status-text').textContent = '场景未就绪';
    console.error(error);
  }
  refreshIcons();
  try {
    scene = window.createBoxScene($('stage'), timeline, renderState, fail);
    ready = true;
    action.disabled = false;
    $('reset-view').disabled = false;
    requestAnimationFrame(() => {
      $('loading').classList.add('ready');
      window.setTimeout(() => { $('loading').hidden = true; }, 650);
    });
  } catch (error) {
    fail(error);
  }

  action.addEventListener('click', () => {
    if (!ready) return;
    if (timeline.snapshot().state === 'closed') timeline.open();
    else timeline.collect();
    renderState(timeline.snapshot());
  });
  $('reset-view').addEventListener('click', () => { if (scene) scene.resetView(); });
  $('reload').addEventListener('click', () => window.location.reload());

  function toggleSettings(open, restoreFocus = false) {
    settings.hidden = !open;
    settingsToggle.setAttribute('aria-expanded', String(open));
    if (open) $('settings-close').focus();
    else if (restoreFocus) settingsToggle.focus();
  }
  settingsToggle.addEventListener('click', () => toggleSettings(settings.hidden));
  $('settings-close').addEventListener('click', () => toggleSettings(false, true));
  document.addEventListener('pointerdown', (event) => {
    if (!settings.hidden && !settings.contains(event.target) && !settingsToggle.contains(event.target)) toggleSettings(false);
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !settings.hidden) toggleSettings(false, true);
  });
  $('density').addEventListener('input', (event) => {
    const value = Number(event.target.value);
    $('density-value').textContent = `${value}%`;
    if (scene) scene.setDensity(value / 100);
  });
  document.querySelectorAll('[data-color]').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('[data-color]').forEach((swatch) => {
        const selected = swatch === button;
        swatch.classList.toggle('selected', selected);
        swatch.setAttribute('aria-pressed', String(selected));
      });
      if (scene) scene.setColor(button.dataset.color);
    });
  });
  $('auto-rotate').addEventListener('change', (event) => { if (scene) scene.setAutoRotate(event.target.checked); });

  function toast(message) {
    window.clearTimeout(toastTimeout);
    $('toast').textContent = message;
    $('toast').hidden = false;
    toastTimeout = window.setTimeout(() => { $('toast').hidden = true; }, 3000);
  }
  if (!document.fullscreenEnabled) $('fullscreen').hidden = true;
  $('fullscreen').addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch (_) {
      toast('当前浏览器暂不支持全屏');
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const fullscreen = Boolean(document.fullscreenElement);
    $('fullscreen').setAttribute('aria-label', fullscreen ? '退出全屏' : '进入全屏');
    $('fullscreen').dataset.tooltip = fullscreen ? '退出全屏' : '全屏';
    setIcon($('fullscreen'), fullscreen ? 'minimize' : 'maximize');
  });
})();
