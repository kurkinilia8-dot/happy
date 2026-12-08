/* Happy Assistant — локальный диалог на WebLLM + WebGPU.
   Модель загружается только по явному действию пользователя.
   Переписка хранится только в памяти текущей страницы. */
(() => {
  'use strict';

  const CONFIG = {
    modelIdF16: 'Qwen2.5-1.5B-Instruct-q4f16_1-MLC',
    modelIdF32: 'Qwen2.5-1.5B-Instruct-q4f32_1-MLC',
    modelLabel: 'Qwen 2.5 1.5B Instruct',
    modelSize: '≈ 1,6–1,8 ГБ памяти GPU',
    contextMessages: 8,
    maxChars: 1000,
    maxTokens: 420,
    minIntervalMs: 1200,
    temperature: 0.7,
    webllmUrl: 'https://esm.run/@mlc-ai/web-llm'
  };

  // Personality Core временно отключён: базовая генерация должна оставаться
  // полностью совместимой с текущей WebLLM-сборкой Safari.
  const SYSTEM_PROMPT = '';

  const SUGGESTIONS = [
    'Разбей мою задачу на маленькие шаги',
    'Помоги сформулировать цель',
    'Предложи небольшую практику на сегодня'
  ];

  let root = null;
  let messages = [];
  let busy = false;
  let lastSent = 0;
  let requestGeneration = 0;
  let loadGeneration = 0;
  let opener = null;
  let webllm = null;
  let engine = null;
  let loading = false;
  let loadCancelled = false;
  let loadTask = null;
  let loadProgress = { progress: 0, text: 'Подготовка…' };
  let gpuState = 'checking';
  let gpuError = '';
  let modelId = CONFIG.modelIdF16;

  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
  const $in = sel => root && root.querySelector(sel);
  const isReady = () => !!engine && !loading;

  function format(text) {
    const inline = s => s.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    let html = '', list = null;
    const close = () => { if (list) { html += `</${list}>`; list = null; } };
    for (const raw of esc(text).split(/\r?\n/)) {
      const line = raw.trim();
      let m;
      if ((m = line.match(/^[-*•]\s+(.*)$/))) {
        if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; }
        html += `<li>${inline(m[1])}</li>`;
      } else if ((m = line.match(/^\d+[.)]\s+(.*)$/))) {
        if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; }
        html += `<li>${inline(m[1])}</li>`;
      } else if (!line) close();
      else { close(); html += `<p>${inline(line)}</p>`; }
    }
    close();
    return html;
  }

  async function checkWebGPU() {
    if (!navigator.gpu) {
      gpuState = 'unsupported';
      gpuError = 'В этом браузере WebGPU недоступен. Попробуй актуальную версию Chrome, Edge или Safari на устройстве с поддерживаемым GPU.';
      return;
    }
    try {
      const adapter = await navigator.gpu.requestAdapter();
      if (!adapter) throw new Error('Браузер не смог получить доступ к GPU.');
      gpuState = 'available';
      modelId = adapter.features?.has('shader-f16') ? CONFIG.modelIdF16 : CONFIG.modelIdF32;
    } catch (err) {
      gpuState = 'unsupported';
      gpuError = err?.message || 'Не удалось получить доступ к WebGPU.';
    }
  }

  function build() {
    root = document.createElement('div');
    root.className = 'assistant-backdrop';
    root.innerHTML = `
      <section class="assistant-sheet" role="dialog" aria-modal="true" aria-labelledby="assistant-title">
        <header class="assistant-head">
          <img src="assets/happy-mascot.png" alt="">
          <div><span class="eyebrow">Happy</span><h2 id="assistant-title">Помощник</h2></div>
          <button type="button" class="icon-btn" data-a="clear" aria-label="Очистить диалог" title="Очистить диалог">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/></svg>
          </button>
          <button type="button" class="icon-btn" data-a="close" aria-label="Закрыть">×</button>
        </header>
        <div class="assistant-body" id="assistant-body"></div>
        <footer class="assistant-foot" id="assistant-foot" hidden></footer>
      </section>`;
    document.body.appendChild(root);
    fitViewport();
  }

  function modelPanel() {
    if (gpuState === 'checking') {
      return `<section class="assistant-model"><b>Проверяем поддержку WebGPU…</b><p>Это нужно, чтобы запускать AI на твоём устройстве.</p></section>`;
    }
    if (gpuState === 'unsupported') {
      return `<section class="assistant-model assistant-model-error">
        <b>Локальный AI пока недоступен</b><p>${esc(gpuError)}</p>
        <small>Сообщения не отправляются на сервер. Для локальной модели необходим WebGPU.</small>
      </section>`;
    }
    if (loading) {
      const pct = Math.max(0, Math.min(100, Math.round((loadProgress.progress || 0) * 100)));
      return `<section class="assistant-model">
        <div class="assistant-model-top"><b>Загружаем ${esc(CONFIG.modelLabel)}</b><strong>${pct}%</strong></div>
        <div class="assistant-progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><i style="width:${pct}%"></i></div>
        <p>${esc(loadProgress.text || 'Загрузка модели…')}</p>
        <button type="button" class="ghost assistant-model-action" data-a="cancel-load">Отменить загрузку</button>
      </section>`;
    }
    if (engine) {
      return `<section class="assistant-model assistant-model-ready">
        <div><b>Happy AI готов</b><p>Модель работает локально на твоём устройстве.</p></div>
        <span class="assistant-model-check" aria-label="Готово">✓</span>
      </section>`;
    }
    return `<section class="assistant-model">
      <b>Локальный AI на твоём устройстве</b>
      <p>Модель: ${esc(CONFIG.modelLabel)} · ${esc(CONFIG.modelSize)} · русский язык</p>
      <p>Первичная загрузка может занять несколько минут. Оценка памяти GPU — не точный размер скачивания; файлы кешируются браузером, если это позволяет его хранилище.</p>
      <button type="button" class="primary assistant-model-action" data-a="load-ai"><svg class="bell-icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg><span>Позвать Happy</span></button>
      <small>Загрузка начнётся только после нажатия. После загрузки запросы и ответы обрабатываются на устройстве.</small>
    </section>`;
  }

  function showChat() {
    $in('#assistant-body').innerHTML = `<div id="assistant-model-slot">${modelPanel()}</div><div class="assistant-list" id="assistant-list" aria-live="polite"></div>`;
    const foot = $in('#assistant-foot');
    foot.hidden = false;
    foot.innerHTML = `
      <form class="assistant-form" id="assistant-form" autocomplete="off">
        <textarea id="assistant-input" rows="1" maxlength="${CONFIG.maxChars}" placeholder="${isReady() ? 'Напиши вопрос или задачу' : 'Сначала загрузи AI'}" aria-label="Сообщение" ${isReady() ? '' : 'disabled'}></textarea>
        <button type="submit" class="primary assistant-send" aria-label="Отправить" ${isReady() ? '' : 'disabled'}>
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>
        </button>
      </form>
      <p class="assistant-note">Работа модели происходит локально через WebGPU. Переписка существует только пока открыта эта страница.</p>`;
    paint();
  }

  function updateModelPanel() {
    const slot = $in('#assistant-model-slot');
    if (slot) slot.innerHTML = modelPanel();
    const input = $in('#assistant-input');
    const send = $in('.assistant-send');
    if (input) {
      input.disabled = !isReady() || busy;
      input.placeholder = isReady() ? 'Напиши вопрос или задачу' : 'Сначала загрузи AI';
    }
    if (send) send.disabled = !isReady() || busy;
  }

  function paint() {
    const list = $in('#assistant-list');
    if (!list) return;
    let html = '';
    if (!messages.length && !busy) {
      html += `<div class="chat-bubble happy-bubble assistant-hello">Привет! Я Happy. Загрузи локальную модель, и мы сможем общаться — без отправки переписки на внешний AI-сервис.</div>
        <div class="assistant-chips">${SUGGESTIONS.map(s => `<button type="button" class="chat-option" data-chip="${esc(s)}" ${isReady() ? '' : 'disabled'}>${esc(s)}</button>`).join('')}</div>`;
    }
    for (const m of messages) {
      if (m.role === 'user') html += `<div class="assistant-msg user">${esc(m.text).replace(/\n/g, '<br>')}</div>`;
      else if (m.role === 'assistant') html += `<div class="assistant-msg bot">${format(m.text)}</div>`;
      else html += `<div class="assistant-msg err" role="alert">${esc(m.text)}${m.retry ? '<button type="button" class="buddy-link" data-a="retry">Повторить</button>' : ''}</div>`;
    }
    if (busy) html += '<div class="assistant-msg bot typing" role="status" aria-label="Happy печатает"><span>Happy печатает</span><i></i><i></i><i></i></div>';
    list.innerHTML = html;
    list.parentElement.scrollTop = list.parentElement.scrollHeight;
  }

  async function loadAI() {
    if (loading || engine || gpuState !== 'available') return;
    loading = true;
    loadCancelled = false;
    const runId = ++loadGeneration;
    loadProgress = { progress: 0, text: 'Подключаем WebLLM…' };
    updateModelPanel();
    const task = (async () => {
      let instance = null;
      try {
        if (!webllm) webllm = await import(CONFIG.webllmUrl);
        if (loadCancelled || runId !== loadGeneration) return;
        instance = new webllm.MLCEngine({
          logLevel: 'WARN',
          initProgressCallback: report => {
            if (loadCancelled || runId !== loadGeneration) return;
            loadProgress = {
              progress: Number(report?.progress) || 0,
              text: report?.text || 'Загрузка и подготовка модели…'
            };
            updateModelPanel();
          }
        });
        engine = instance;
        await instance.reload(modelId, { context_window_size: 4096 });
        if (loadCancelled || runId !== loadGeneration) {
          await instance.unload();
          if (engine === instance) engine = null;
          return;
        }
        messages = [];
      } catch (err) {
        if (!loadCancelled && runId === loadGeneration) {
          const detail = String(err?.message || err || '');
          messages.push({ role: 'error', text: detail.includes('WebGPU') || detail.includes('GPU')
            ? 'Не удалось запустить модель на GPU. Возможно, устройству не хватает памяти или браузер не поддерживает нужные возможности WebGPU.'
            : `Не удалось загрузить модель. ${detail.slice(0, 260)}`, retry: true });
        }
        if (instance && engine === instance) {
          try { await instance.unload(); } catch (_) {}
          if (engine === instance) engine = null;
        }
      } finally {
        if (runId === loadGeneration) {
          loading = false;
          loadTask = null;
          updateModelPanel();
          paint();
        }
      }
    })();
    loadTask = task;
    await task;
  }

  async function cancelLoad() {
    if (!loading) return;
    loadCancelled = true;
    ++loadGeneration;
    loading = false;
    loadTask = null;
    loadProgress = { progress: loadProgress.progress, text: 'Загрузка отменена' };
    updateModelPanel();
    const activeEngine = engine;
    if (activeEngine) {
      try { await activeEngine.unload(); } catch (_) {}
      if (engine === activeEngine) engine = null;
      updateModelPanel();
    }
  }

  function setBusy(v) {
    busy = v;
    const send = $in('.assistant-send');
    if (send) send.disabled = v || !isReady();
    const input = $in('#assistant-input');
    if (input) input.disabled = v || !isReady();
  }

  async function request() {
    if (!engine) return;
    const requestId = ++requestGeneration;
    setBusy(true);
    paint();
    const payload = [
      ...(SYSTEM_PROMPT ? [{ role: 'system', content: SYSTEM_PROMPT }] : []),
      ...messages.filter(m => m.role === 'user' || m.role === 'assistant')
        .slice(-CONFIG.contextMessages)
        .map(m => ({ role: m.role, content: m.text }))
    ];
    try {
      const result = await engine.chat.completions.create({
        messages: payload,
        temperature: CONFIG.temperature,
        max_tokens: CONFIG.maxTokens
      });
      if (requestId !== requestGeneration) return;
      const reply = result?.choices?.[0]?.message?.content;
      if (!reply) throw new Error('Модель вернула пустой ответ.');
      messages.push({ role: 'assistant', text: String(reply).trim() });
    } catch (err) {
      if (requestId === requestGeneration) {
        messages.push({ role: 'error', text: `Не получилось получить ответ от локальной модели. ${String(err?.message || '').slice(0, 180)}`, retry: true });
      }
    } finally {
      if (requestId === requestGeneration) {
        setBusy(false);
        paint();
        const input = $in('#assistant-input');
        if (input) input.focus();
      }
    }
  }

  function send(text) {
    text = String(text || '').trim();
    if (!text || busy) return;
    if (!engine) {
      messages.push({ role: 'error', text: 'Сначала позови Happy, чтобы подготовить локальный разговор.', retry: false });
      return paint();
    }
    if (Date.now() - lastSent < CONFIG.minIntervalMs) return;
    lastSent = Date.now();
    messages = messages.filter(m => m.role !== 'error');
    messages.push({ role: 'user', text: text.slice(0, CONFIG.maxChars) });
    const input = $in('#assistant-input');
    if (input) { input.value = ''; autosize(input); }
    request();
  }

  function autosize(el) {
    el.style.height = 'auto';
    el.style.height = Math.min(el.scrollHeight, 120) + 'px';
  }

  function open(trigger) {
    if (root) return;
    opener = trigger || document.activeElement;
    messages = [];
    busy = false;
    build();
    document.documentElement.classList.add('assistant-open');
    if (window.visualViewport) {
      visualViewport.addEventListener('resize', fitViewport);
      visualViewport.addEventListener('scroll', fitViewport);
    }
    showChat();
    if (gpuState === 'checking') checkWebGPU().then(updateModelPanel);
  }

  function close() {
    if (!root) return;
    ++requestGeneration;
    if (engine?.interruptGenerate) engine.interruptGenerate();
    busy = false;
    messages = [];
    if (window.visualViewport) {
      visualViewport.removeEventListener('resize', fitViewport);
      visualViewport.removeEventListener('scroll', fitViewport);
    }
    root.remove();
    root = null;
    document.documentElement.classList.remove('assistant-open');
    if (opener && opener.isConnected && opener.focus) opener.focus();
  }

  function clearDialog() {
    ++requestGeneration;
    messages = [];
    busy = false;
    if (engine?.interruptGenerate) engine.interruptGenerate();
    setBusy(false);
    paint();
    const input = $in('#assistant-input');
    if (input) { input.value = ''; autosize(input); input.focus(); }
  }

  function fitViewport() {
    if (!root || !window.visualViewport) return;
    root.style.top = visualViewport.offsetTop + 'px';
    root.style.height = visualViewport.height + 'px';
    root.style.bottom = 'auto';
  }

  document.addEventListener('click', async e => {
    const trigger = e.target.closest('[data-open-assistant]');
    if (trigger) {
      document.getElementById('happy-buddy-panel')?.classList.remove('is-open');
      open(trigger);
      return;
    }
    if (!root) return;
    if (e.target === root) return close();
    const act = e.target.closest('[data-a]');
    const chip = e.target.closest('[data-chip]');
    if (chip) {
      const input = $in('#assistant-input');
      if (input && isReady()) { input.value = chip.dataset.chip; autosize(input); input.focus(); }
      return;
    }
    if (!act) return;
    const action = act.dataset.a;
    if (action === 'close') close();
    else if (action === 'clear') clearDialog();
    else if (action === 'load-ai') loadAI();
    else if (action === 'cancel-load') cancelLoad();
    else if (action === 'retry' && !busy) {
      messages = messages.filter(m => m.role !== 'error');
      if (engine) request();
      else loadAI();
    }
  });

  document.addEventListener('submit', e => {
    if (e.target.id !== 'assistant-form') return;
    e.preventDefault();
    send($in('#assistant-input')?.value);
  });

  document.addEventListener('input', e => {
    if (e.target.id === 'assistant-input') autosize(e.target);
  });

  document.addEventListener('keydown', e => {
    if (!root) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); return; }
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.id === 'assistant-input') {
      e.preventDefault();
      send(e.target.value);
      return;
    }
    if (e.key === 'Tab') {
      const items = [...root.querySelectorAll('button:not([disabled]), textarea:not([disabled])')].filter(x => x.offsetParent !== null);
      if (!items.length) return;
      const first = items[0], last = items[items.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    }
  });

  window.HappyAssistant = { open, close, loadAI };
})();
