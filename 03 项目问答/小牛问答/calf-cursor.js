(() => {
  if (matchMedia('(hover: none), (pointer: coarse)').matches) return;

  const assetBase = document.currentScript.src;
  const frameWidth = 240;
  const frameHeight = 186;
  const columns = 12;
  const framesPerSecond = 24;
  // 点击后抬头到位再开始计时，至少完整播完一轮「抬头嚼草停顿」（40 帧 ≈ 1.67 秒，含眨眼）才低头
  const attentionHoldDuration = 1500;
  // New eating atlas phases (121 frames, 24 fps, from the reference video).
  const GRAZE_START = 0, GRAZE_END = 28;     // head down, chewing (seamless loop)
  const RAISE_START = 29, RAISE_END = 54;     // head lifts
  const HOLD_START = 55, HOLD_END = 94;       // head up, chewing with grass (pause)
  const LOWER_START = 95, LOWER_END = 104;    // head lowers
  const track = document.createElement('div');
  track.id = 'finance-calf-track';

  const calf = document.createElement('button');
  calf.id = 'finance-calf-cursor';
  calf.type = 'button';
  calf.setAttribute('aria-label', '小牛，点击打开项目咨询');
  calf.setAttribute('aria-haspopup', 'dialog');
  calf.setAttribute('aria-controls', 'finance-calf-chat');
  calf.setAttribute('aria-expanded', 'false');
  calf.dataset.state = 'idle';
  const canvas = document.createElement('canvas');
  canvas.className = 'calf-art';
  canvas.width = frameWidth;
  canvas.height = frameHeight;
  canvas.setAttribute('aria-hidden', 'true');
  calf.append(canvas);
  const grass = document.createElement('span');
  grass.className = 'calf-grass';
  grass.setAttribute('aria-hidden', 'true');
  grass.innerHTML = `<svg viewBox="0 0 120 24" focusable="false">
    <path d="M8 23 3 14 12 19 11 7 18 18 24 4 25 23 M37 23 34 13 42 19 44 5 49 18 56 9 53 23 M77 23 73 12 82 18 82 4 89 18 96 8 94 23 M101 23 98 14 106 19 109 6 114 19 119 13 116 23"/>
  </svg>`;
  const bubble = document.createElement('span');
  bubble.className = 'calf-bubble';
  bubble.textContent = '有什么问题吗？';
  bubble.setAttribute('aria-hidden', 'true');
  calf.append(grass, bubble);
  track.append(calf);
  document.body.append(track);

  const context = canvas.getContext('2d');
  if (!context) {
    track.remove();
    return;
  }

  const chat = document.createElement('section');
  chat.id = 'finance-calf-chat';
  chat.className = 'calf-chat';
  chat.hidden = true;
  chat.setAttribute('role', 'dialog');
  chat.setAttribute('aria-labelledby', 'calf-chat-title');
  chat.innerHTML = `
    <header class="calf-chat-header" title="按住拖动窗口 · 双击复位位置和大小">
      <span class="calf-chat-avatar" aria-hidden="true">AI</span>
      <div class="calf-chat-heading"><h2 id="calf-chat-title">项目咨询</h2><p>金融工程智能体 · 可拖动缩放</p></div>
      <button class="calf-chat-close" type="button" aria-label="关闭项目咨询">×</button>
    </header>
    <div class="calf-chat-service" data-state="loading"><span class="calf-chat-service-dot" aria-hidden="true"></span><span class="calf-chat-service-text">正在连接云端大模型…</span></div>
    <div class="calf-chat-messages" role="log" aria-label="咨询消息" aria-live="polite" aria-relevant="additions">
      <div class="calf-chat-welcome">
        <p class="calf-chat-eyebrow">和小牛聊聊</p>
        <h3>有什么问题吗？</h3>
        <p class="calf-chat-welcome-desc"></p>
        <div class="calf-chat-suggestions">
          <button type="button">这五个模块怎么使用？</button>
          <button type="button">如何比较不同融资方案？</button>
          <button type="button">NII 和 EVE 分别代表什么？</button>
        </div>
      </div>
    </div>
    <form class="calf-chat-form">
      <label class="calf-visually-hidden" for="calf-chat-input">咨询问题</label>
      <input hidden class="calf-file-picker" type="file" multiple accept=".txt,.md,.csv,.json,.pdf,.docx,image/png,image/jpeg,image/webp">
      <div class="calf-attachments" aria-live="polite"></div>
      <textarea id="calf-chat-input" rows="2" placeholder="输入问题，或粘贴截图…" aria-describedby="calf-chat-note"></textarea>
      <div class="calf-chat-compose-actions"><button type="button" class="calf-attach" title="支持 PDF、Word (.docx)、TXT、MD、CSV、JSON、PNG、JPG、WebP"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="m20 11-8.5 8.5a6 6 0 0 1-8.5-8.5l9-9a4 4 0 0 1 5.7 5.7l-9 9a2 2 0 0 1-2.8-2.8l8.4-8.4"/></svg>文件 / 图片</button><span>Shift + Enter 换行</span><button class="calf-chat-send" type="submit" disabled>发送 <span aria-hidden="true">↗</span></button></div>
    </form>
    <p id="calf-chat-note" class="calf-chat-note" role="status"></p>
    <span class="calf-chat-resize" data-resize="n" aria-hidden="true"></span>
    <span class="calf-chat-resize" data-resize="s" aria-hidden="true"></span>
    <span class="calf-chat-resize" data-resize="e" aria-hidden="true"></span>
    <span class="calf-chat-resize" data-resize="w" aria-hidden="true"></span>
    <span class="calf-chat-resize" data-resize="ne" aria-hidden="true"></span>
    <span class="calf-chat-resize" data-resize="nw" aria-hidden="true"></span>
    <span class="calf-chat-resize" data-resize="sw" aria-hidden="true"></span>
    <span class="calf-chat-resize" data-resize="se" aria-hidden="true"><svg class="calf-chat-grip" viewBox="0 0 16 16" focusable="false"><path d="M15 7 7 15M15 11.5 11.5 15"/></svg></span>`;
  document.body.append(chat);

  const input = chat.querySelector('textarea');
  const sendButton = chat.querySelector('.calf-chat-send');
  const messages = chat.querySelector('.calf-chat-messages');
  const note = chat.querySelector('.calf-chat-note');
  const form = chat.querySelector('.calf-chat-form');
  const service = chat.querySelector('.calf-chat-service');
  const serviceText = chat.querySelector('.calf-chat-service-text');
  const welcomeDesc = chat.querySelector('.calf-chat-welcome-desc');
  const header = chat.querySelector('.calf-chat-header');
  const history = [];

  // ---- 对话框位置与大小：拖动标题栏移动，拖动边缘或四角缩放，双击标题栏复位 ----
  const CHAT_RECT_KEY = 'finance-calf-chat-rect-v1';
  const CHAT_MIN_WIDTH = 300;
  // 留出标题栏、输入区与底部说明的高度，缩小到下限时消息区仍可阅读和滚动。
  const CHAT_MIN_HEIGHT = 420;
  const CHAT_VIEWPORT_MARGIN = 16;
  let chatFloating = false;
  let dragSession = null;
  let resizeSession = null;

  const currentChatRect = () => {
    const r = chat.getBoundingClientRect();
    return { left: r.left, top: r.top, width: r.width, height: r.height };
  };
  const clampChatRect = rect => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const m = CHAT_VIEWPORT_MARGIN;
    const maxW = Math.max(160, vw - m * 2);
    const maxH = Math.max(200, vh - m * 2);
    const width = Math.min(Math.max(rect.width, Math.min(CHAT_MIN_WIDTH, maxW)), maxW);
    const height = Math.min(Math.max(rect.height, Math.min(CHAT_MIN_HEIGHT, maxH)), maxH);
    const left = Math.min(Math.max(rect.left, m), Math.max(m, vw - m - width));
    const top = Math.min(Math.max(rect.top, m), Math.max(m, vh - m - height));
    return { left, top, width, height };
  };
  const applyChatRect = rect => {
    const fitted = clampChatRect(rect);
    chat.style.left = `${Math.round(fitted.left)}px`;
    chat.style.top = `${Math.round(fitted.top)}px`;
    chat.style.right = 'auto';
    chat.style.bottom = 'auto';
    chat.style.width = `${Math.round(fitted.width)}px`;
    chat.style.height = `${Math.round(fitted.height)}px`;
    chat.classList.add('is-floating');
    chatFloating = true;
  };
  const saveChatRect = () => {
    if (chat.hidden) return;
    try {
      const r = currentChatRect();
      if (!r.width || !r.height) return;
      localStorage.setItem(CHAT_RECT_KEY, JSON.stringify({
        left: Math.round(r.left), top: Math.round(r.top),
        width: Math.round(r.width), height: Math.round(r.height)
      }));
    } catch (error) { /* localStorage 不可用时忽略，仍可拖动和缩放 */ }
  };
  const loadChatRect = () => {
    try {
      const raw = localStorage.getItem(CHAT_RECT_KEY);
      if (!raw) return null;
      const data = JSON.parse(raw);
      const ok = data && ['left', 'top', 'width', 'height'].every(key => typeof data[key] === 'number' && isFinite(data[key]));
      return ok ? { left: data.left, top: data.top, width: data.width, height: data.height } : null;
    } catch (error) {
      return null;
    }
  };
  const restoreChatGeometry = () => {
    if (chatFloating) {
      // 用内联的几何值复位，避免读取仍处于开合动画 transform 中的边界矩形。
      const inline = {
        left: parseFloat(chat.style.left), top: parseFloat(chat.style.top),
        width: parseFloat(chat.style.width), height: parseFloat(chat.style.height)
      };
      if (['left', 'top', 'width', 'height'].every(key => isFinite(inline[key]))) applyChatRect(inline);
      else applyChatRect(currentChatRect());
      return;
    }
    const saved = loadChatRect();
    if (saved) applyChatRect(saved);
  };
  const resetChatGeometry = () => {
    chat.style.left = '';
    chat.style.top = '';
    chat.style.right = '';
    chat.style.bottom = '';
    chat.style.width = '';
    chat.style.height = '';
    chat.classList.remove('is-floating', 'is-dragging', 'is-resizing');
    chatFloating = false;
    dragSession = null;
    resizeSession = null;
    try { localStorage.removeItem(CHAT_RECT_KEY); } catch (error) { /* noop */ }
  };
  const isChatHeaderControl = target => !!(target && target.closest && target.closest('button, a, input, textarea, select'));

  chat.querySelectorAll('[data-resize]').forEach(handle => {
    handle.addEventListener('pointerdown', event => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (dragSession) return;
      event.preventDefault();
      event.stopPropagation();
      if (!chatFloating) applyChatRect(currentChatRect());
      const r = currentChatRect();
      resizeSession = {
        pointerId: event.pointerId, handle, dir: handle.dataset.resize || '',
        startX: event.clientX, startY: event.clientY,
        left: r.left, top: r.top, right: r.left + r.width, bottom: r.top + r.height
      };
      chat.classList.add('is-resizing');
      try { handle.setPointerCapture(event.pointerId); } catch (error) { /* noop */ }
    });
    handle.addEventListener('pointermove', event => {
      if (!resizeSession || event.pointerId !== resizeSession.pointerId) return;
      const s = resizeSession;
      const dir = s.dir;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const m = CHAT_VIEWPORT_MARGIN;
      const dx = event.clientX - s.startX;
      const dy = event.clientY - s.startY;
      let left = s.left, top = s.top, right = s.right, bottom = s.bottom;
      if (dir.includes('e')) right = Math.max(Math.min(s.right + dx, vw - m), s.left + CHAT_MIN_WIDTH);
      if (dir.includes('w')) left = Math.min(Math.max(s.left + dx, m), s.right - CHAT_MIN_WIDTH);
      if (dir.includes('s')) bottom = Math.max(Math.min(s.bottom + dy, vh - m), s.top + CHAT_MIN_HEIGHT);
      if (dir.includes('n')) top = Math.min(Math.max(s.top + dy, m), s.bottom - CHAT_MIN_HEIGHT);
      s.left = left; s.top = top; s.right = right; s.bottom = bottom;
      s.startX = event.clientX; s.startY = event.clientY;
      applyChatRect({ left, top, width: right - left, height: bottom - top });
    });
    const endResize = () => {
      if (!resizeSession) return;
      resizeSession = null;
      chat.classList.remove('is-resizing');
      saveChatRect();
    };
    handle.addEventListener('pointerup', endResize);
    handle.addEventListener('pointercancel', endResize);
    handle.addEventListener('lostpointercapture', endResize);
  });

  header.addEventListener('pointerdown', event => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (resizeSession || isChatHeaderControl(event.target)) return;
    event.preventDefault();
    if (!chatFloating) applyChatRect(currentChatRect());
    const r = currentChatRect();
    dragSession = {
      pointerId: event.pointerId, startX: event.clientX, startY: event.clientY,
      left: r.left, top: r.top, width: r.width, height: r.height
    };
    chat.classList.add('is-dragging');
    try { header.setPointerCapture(event.pointerId); } catch (error) { /* noop */ }
  });
  header.addEventListener('pointermove', event => {
    if (!dragSession || event.pointerId !== dragSession.pointerId) return;
    const s = dragSession;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const m = CHAT_VIEWPORT_MARGIN;
    const maxLeft = Math.max(m, vw - m - s.width);
    const maxTop = Math.max(m, vh - m - s.height);
    const left = Math.min(Math.max(s.left + event.clientX - s.startX, m), maxLeft);
    const top = Math.min(Math.max(s.top + event.clientY - s.startY, m), maxTop);
    s.left = left; s.top = top;
    s.startX = event.clientX; s.startY = event.clientY;
    chat.style.left = `${Math.round(left)}px`;
    chat.style.top = `${Math.round(top)}px`;
  });
  const endDrag = () => {
    if (!dragSession) return;
    dragSession = null;
    chat.classList.remove('is-dragging');
    saveChatRect();
  };
  header.addEventListener('pointerup', endDrag);
  header.addEventListener('pointercancel', endDrag);
  header.addEventListener('lostpointercapture', endDrag);
  header.addEventListener('dblclick', event => {
    if (isChatHeaderControl(event.target)) return;
    resetChatGeometry();
  });
  const cloudQA = window.FinanceCloudQA || null;
  let pendingAsks = 0;
  let ready = false;
  let interactionReady = false;
  let targetX = 0;
  let x = 0;
  let visible = false;
  let enabled = false;
  track.hidden = !enabled;
  let hovered = false;
  let keyboardFocused = false;
  let chatOpen = false;
  let pointerX = null;
  let direction = 1;
  let mode = 'idle';
  let animationTime = 0;
  let attentionPhase = 'raising';
  let attentionFrame = RAISE_START;
  let approachFrame = 64;
  let attentionUntil = 0;
  let previousFrame = '';
  let previousTime = 0;

  const runningAtlas = new Image();
  const interactionAtlas = new Image();
  runningAtlas.onload = () => {
    ready = true;
    calf.classList.toggle('is-visible', visible && enabled);
  };
  interactionAtlas.onload = () => { interactionReady = true; };
  runningAtlas.src = new URL('奔跑动画图集.webp', assetBase).href;
  interactionAtlas.src = new URL('吃草互动动画图集.webp', assetBase).href;

  const maxPosition = () => Math.max(0, track.clientWidth - calf.offsetWidth);
  const updateTarget = () => {
    if (pointerX === null) return;
    targetX = Math.max(0, Math.min(maxPosition(),
      pointerX - track.getBoundingClientRect().left - calf.offsetWidth / 2));
  };
  const setMode = nextMode => {
    if (mode === nextMode) return;
    mode = nextMode;
    animationTime = 0;
    calf.dataset.state = mode;
  };
  const requestAttention = () => {
    attentionUntil = performance.now() + attentionHoldDuration;
    if (mode === 'attention') return;
    attentionFrame = RAISE_START;
    attentionPhase = 'raising';
    setMode('attention');
  };
  const closeChat = (restoreFocus = false) => {
    chatOpen = false;
    chat.hidden = true;
    calf.setAttribute('aria-expanded', 'false');
    calf.classList.remove('has-chat');
    if (mode === 'attention') setMode('grazing');
    if (restoreFocus) calf.focus({ preventScroll: true });
    updateTarget();
  };
  const openChat = () => {
    chatOpen = true;
    chat.hidden = false;
    restoreChatGeometry(); input.focus({preventScroll:true});
    calf.setAttribute('aria-expanded', 'true');
    calf.classList.add('has-chat');
    requestAttention();
  };

  // ---- 项目咨询：云端大模型（03 项目问答/小牛问答/cloud-qa.js），每次提问自动附带网站项目信息 ----
  const escapeHtml = value => String(value == null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  const inlineMarkdown = escaped => escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const renderMarkdown = text => {
    const lines = String(text == null ? '' : text).replace(/\r\n?/g, '\n').split('\n');
    const html = [];
    let para = [];
    let list = null;
    const flushPara = () => {
      if (para.length) { html.push('<p>' + inlineMarkdown(para.join('<br>')) + '</p>'); para = []; }
    };
    const closeList = () => {
      if (list) { html.push('</' + list + '>'); list = null; }
    };
    lines.forEach(raw => {
      const line = raw.trim();
      if (!line) { flushPara(); closeList(); return; }
      let m;
      if ((m = line.match(/^#{1,4}\s+(.*)$/))) {
        flushPara(); closeList();
        html.push('<h4>' + inlineMarkdown(escapeHtml(m[1])) + '</h4>');
        return;
      }
      if ((m = line.match(/^[-*•]\s+(.*)$/))) {
        flushPara();
        if (list !== 'ul') { closeList(); html.push('<ul>'); list = 'ul'; }
        html.push('<li>' + inlineMarkdown(escapeHtml(m[1])) + '</li>');
        return;
      }
      if ((m = line.match(/^\d+[.、)]\s+(.*)$/))) {
        flushPara();
        if (list !== 'ol') { closeList(); html.push('<ol>'); list = 'ol'; }
        html.push('<li>' + inlineMarkdown(escapeHtml(m[1])) + '</li>');
        return;
      }
      if ((m = line.match(/^>\s?(.*)$/))) {
        flushPara(); closeList();
        html.push('<blockquote>' + inlineMarkdown(escapeHtml(m[1])) + '</blockquote>');
        return;
      }
      closeList();
      para.push(escapeHtml(line));
    });
    flushPara(); closeList();
    return html.join('');
  };

  const defaultNote = () => '发送后，问题、项目数据、历史方案测算和附件将交给云端模型处理，请先移除敏感信息。';
  const setService = (state, text) => {
    service.dataset.state = state;
    serviceText.textContent = text;
  };
  welcomeDesc.textContent='可以直接打字，也可以上传文档、图片或粘贴截图，结合当前项目提问。';
  note.textContent = defaultNote();

const picker=form.querySelector('.calf-file-picker');
  const tray=form.querySelector('.calf-attachments');
  const add=form.querySelector('.calf-attach');
  const retries=new WeakMap();
  const attachments=[];
  let reading=false;
  const updateSendState=()=>{
    sendButton.disabled=reading||pendingAsks>0||(!input.value.trim()&&!attachments.length);
    add.disabled=reading;
  };
  function showFiles(){
    tray.replaceChildren();
    for(const file of attachments){
      const row=document.createElement('div'),name=document.createElement('span'),remove=document.createElement('button');
      if(file.url){const img=new Image();img.src=file.url;img.alt='';row.append(img)}
      name.textContent=file.name;name.title=file.name;
      remove.type='button';remove.textContent='×';remove.setAttribute('aria-label','移除 '+file.name);
      remove.onclick=()=>{attachments.splice(attachments.indexOf(file),1);showFiles();input.focus()};
      row.append(name,remove);tray.append(row);
    }
    updateSendState();
  }
  async function addFiles(files){
    if(reading||!files.length)return;
    reading=true;updateSendState();
    const errors=[];
    for(const f of files){
      note.textContent='正在本地读取 '+f.name;
      try{
        if(attachments.length>=5)throw Error('每次最多添加 5 个附件');
        if(f.size>15*1024*1024)throw Error('单个文件不能超过 15 MB');
        if(/^image\/(png|jpeg|webp)$/i.test(f.type)){
          const url=await new Promise((ok,no)=>{
            const reader=new FileReader();reader.onload=()=>ok(reader.result);reader.onerror=()=>no(Error('图片读取失败'));reader.readAsDataURL(f);
          });
          const img=new Image();img.src=url;await img.decode();
          attachments.push({name:f.name,url});
        }else{
          const text=(await (/\.(txt|csv|md|json)$/i.test(f.name)?f.text():window.readBankDocument?.(f)))?.trim();
          if(!text)throw Error('未读取到文字，请使用文字版文档或上传截图');
          attachments.push({name:f.name,text});
        }
      }catch(err){errors.push(f.name+' · '+err.message)}
    }
    reading=false;showFiles();
    note.textContent=errors.join('；')||defaultNote();input.focus();
  }
  add.onclick=()=>picker.click();
  picker.onchange=()=>{const files=Array.from(picker.files);picker.value='';addFiles(files)};
  input.addEventListener('paste',ev=>{
    const files=Array.from(ev.clipboardData?.files||[]);
    if(files.length){ev.preventDefault();addFiles(files)}
  });
  form.addEventListener('dragover',ev=>ev.preventDefault());
  form.addEventListener('drop',ev=>{ev.preventDefault();addFiles(Array.from(ev.dataTransfer.files))});
  const scrollMessages = () => { messages.scrollTop = messages.scrollHeight; };

  const initCloud = () => {
    if (!cloudQA || typeof cloudQA.listModels !== 'function') {
      setService('error', '未找到云端问答脚本 · 请检查 03 项目问答/小牛问答/cloud-qa.js');
      if (!pendingAsks) note.textContent = '云端问答脚本未加载，请确认项目文件夹完整后刷新页面。';
      return;
    }
    if (typeof cloudQA.resetModel === 'function') cloudQA.resetModel();
    setService('loading', '正在连接云端大模型…');
    cloudQA.listModels().then(list => {
      const available = (list || []).filter(item => item && item.id && item.disabled !== true && item.enabled !== false);
      if (!available.length) {
        const error = new Error('云端没有可用的大模型');
        error.code = 'no_model';
        throw error;
      }
      setService('ready','云端大模型已就绪 · 免登录');
      if (!pendingAsks) note.textContent = defaultNote();
    }).catch(error => {
      const info = (cloudQA && typeof cloudQA.friendly === 'function')
        ? cloudQA.friendly(error)
        : { title: '连接失败', message: '请检查网络后重试。' };
      const serviceState = info.title && info.title !== '云端连接失败'
        ? '云端连接失败 · ' + info.title
        : '云端连接失败 · 请检查网络后重试';
      setService('error', serviceState);
      if (!pendingAsks) note.textContent = '云端暂时连接不上：' + (info.message || '请检查网络后重试。');
    });
  };

  const showCloudError = (bubble, question, info) => {
    bubble.dataset.streaming = '';
    bubble.classList.remove('is-pending', 'is-streaming', 'is-cloud', 'is-answer-done');
    bubble.classList.add('is-error');
    bubble.innerHTML = '<div class="calf-chat-answer-body"><p><strong>' + escapeHtml(info.title || '云端暂不可用') +
      '</strong><br>' + escapeHtml(info.message || '请稍后重试。') + '</p></div>' +
      '<button type="button" class="calf-chat-retry" data-calf-retry="' + escapeHtml(question) + '">重试</button>';
    note.textContent = '回答失败：' + (info.message || '请稍后重试。');
    scrollMessages();
  };

  const askCloudAnswer = (bubble, question, snapshot, files) => {
    bubble.innerHTML = '<span class="calf-chat-typing" aria-hidden="true"><i></i><i></i><i></i></span><span>正在请求云端大模型…</span><button type="button" class="calf-chat-stop">停止</button>';
    note.textContent='正在请求云端大模型…';
    scrollMessages();
    const controller = new AbortController();
    let latest = '';
    let painted = '';
    let flushTimer = 0;
    const flush = () => {
      flushTimer = 0;
      if (!latest) return;
      painted = latest;
      if (bubble.dataset.streaming !== '1') {
        bubble.dataset.streaming = '1';
        bubble.classList.remove('is-pending', 'is-error');
        bubble.classList.add('is-cloud', 'is-streaming');
        bubble.innerHTML = '<div class="calf-chat-answer-body"></div><div class="calf-chat-answer-footer"><span class="calf-chat-answer-meta">云端大模型生成中…</span><button type="button" class="calf-chat-stop">停止</button></div>';
        note.textContent='云端大模型正在作答…';
      }
      const body = bubble.querySelector('.calf-chat-answer-body');
      if (body) body.innerHTML = renderMarkdown(latest);
      scrollMessages();
    };
    const onDelta = text => {
      latest = text;
      if (!flushTimer) flushTimer = setTimeout(flush, 60);
    };
    const stopFlush = () => { if (flushTimer) { clearTimeout(flushTimer); flushTimer = 0; } };
    const onBubbleClick = event => {
      if (!event.target.closest('.calf-chat-stop')) return;
      event.preventDefault();
      controller.abort();
    };
    bubble.addEventListener('click', onBubbleClick);
    const cloudMeta = (modelName, suffix) => '<div class="calf-chat-answer-footer"><span class="calf-chat-answer-meta">' +
      escapeHtml('云端大模型' + (modelName ? '（' + modelName + '）' : '') + (window.workbenchSkills?' · 已调用 S1–S5':' · 已附带网站项目信息') + (suffix || '') + ' · 内容由 AI 生成，请以页面实际结果为准') + '</span></div>';
    const tidyPartial = text => {
      let out = String(text || '');
      const stars = (out.match(/\*\*/g) || []).length;
      if (stars % 2) out = out.replace(/\*\*([^*]*)$/, '$1');
      const ticks = (out.match(/`/g) || []).length;
      if (ticks % 2) out = out.replace(/`([^`]*)$/, '$1');
      return out;
    };
    const finishBubble = (text, modelName, suffix) => {
      stopFlush();
      bubble.dataset.streaming = '';
      bubble.removeEventListener('click', onBubbleClick);
      bubble.classList.remove('is-pending', 'is-streaming', 'is-error');
      bubble.classList.add('is-cloud', 'is-answer-done');
      // 仅手动「停止」时回答可能停在半个 Markdown 标记上，做闭合整理；正常回答原样展示。
      const stopped = suffix && suffix.indexOf('已停止生成') !== -1;
      const shown = stopped ? tidyPartial(text) : text;
      bubble.innerHTML = '<div class="calf-chat-answer-body">' + renderMarkdown(shown) + '</div>' + cloudMeta(modelName, suffix);
      scrollMessages();
    };

    const onRetry = () => {
      // 云端偶发空回复或流中断：重置气泡，等待自动重试，避免残留上次的部分内容。
      stopFlush();
      latest = '';
      painted = '';
      bubble.dataset.streaming = '';
      bubble.classList.remove('is-error', 'is-cloud', 'is-streaming', 'is-answer-done');
      bubble.classList.add('is-pending');
      bubble.innerHTML = '<span class="calf-chat-typing" aria-hidden="true"><i></i><i></i><i></i></span><span>云端这次没有返回内容，正在自动重试…</span><button type="button" class="calf-chat-stop">停止</button>';
      note.textContent = '云端本次回复为空或中断，正在自动重试一次…';
      scrollMessages();
    };

    return cloudQA.ask(question, {
      history: snapshot, files,
      signal: controller.signal,
      onDelta: onDelta,
      onRetry: onRetry
    }).then(res => {
      const answerText = String(res.answer || '').trim();
      if (!answerText) {
        const empty = new Error('云端没有返回内容');
        empty.code = 'empty_answer';
        throw empty;
      }
      const modelName = res.model ? (res.model.name || res.model.id || '') : '';
      finishBubble(answerText, modelName, '');
      history.push({ role: 'user', content: question });
      history.push({ role: 'assistant', content: answerText });
      note.textContent=res.finishReason==='length'?'已达到云端单次输出上限，可输入“继续”接着提问。':defaultNote();
      return true;
    }).catch(error => {
      stopFlush();
      const info = (cloudQA && typeof cloudQA.friendly === 'function')
        ? cloudQA.friendly(error)
        : { title: '云端暂不可用', message: '请稍后重试。' };
      const partial = String((error && error.partialAnswer) || latest || painted || '');
      if (info.stopped) {
        bubble.removeEventListener('click', onBubbleClick);
        if (partial.trim()) {
          finishBubble(partial, '', ' · 已停止生成');
          history.push({ role: 'user', content: question });
          history.push({ role: 'assistant', content: partial });
          note.textContent = '已停止生成 · 以上为停止前云端大模型生成的部分内容';
        } else {
          bubble.dataset.streaming = '';
          bubble.classList.remove('is-pending', 'is-streaming', 'is-cloud', 'is-answer-done');
          bubble.classList.add('is-none');
          bubble.innerHTML = '<div class="calf-chat-answer-body"><p>已停止生成。</p></div>';
          note.textContent = '已停止生成本次云端回答，可重新提问。';
          scrollMessages();
        }
        return true;
      }
      showCloudError(bubble, question, info);
      return false;
    });
  };

  const askQuestion = (question, files=[],retrying=false) => {
    const userMessage = document.createElement('p');
    userMessage.className = 'calf-chat-user-message';
    userMessage.textContent = [question,...files.map(f=>'📎 '+f.name)].join('\n');
    messages.append(userMessage);
    const bubble = document.createElement('div');
    bubble.className = 'calf-chat-answer is-pending';
    bubble.setAttribute('role', 'group');
    bubble.setAttribute('aria-label', '小牛的回答');
    bubble.innerHTML = '<span class="calf-chat-typing" aria-hidden="true"><i></i><i></i><i></i></span><span>正在请求云端大模型…</span><button type="button" class="calf-chat-stop">停止</button>';
    messages.append(bubble);
    if(files.length)retries.set(bubble,files);
    if(!retrying) input.value = '';
    pendingAsks += 1;
    updateSendState();
    scrollMessages();
    requestAttention();
    const snapshot = history.slice();
    const run = () => {
      if (!cloudQA || typeof cloudQA.ask !== 'function') {
        const error = new Error('未找到云端问答脚本');
        error.code = 'not_configured';
        return Promise.reject(error);
      }
      return askCloudAnswer(bubble, question, snapshot, files);
    };
    run().catch(error => {
      const info = (cloudQA && typeof cloudQA.friendly === 'function')
        ? cloudQA.friendly(error)
        : { title: '云端暂不可用', message: '请稍后重试。' };
      showCloudError(bubble, question, info);
    }).then(() => {
      pendingAsks -= 1;
      updateSendState();
      if (chatOpen) input.focus();
    });
  };

  calf.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch') return;
    hovered = true;
    calf.classList.add('is-hovered');
  });
  calf.addEventListener('pointerleave', () => {
    hovered = false;
    calf.classList.remove('is-hovered');
    updateTarget();
  });
  calf.addEventListener('focus', () => {
    keyboardFocused = calf.matches(':focus-visible');
  });
  calf.addEventListener('blur', () => { keyboardFocused = false; });
  calf.addEventListener('click', () => {
    openChat();
  });
  chat.querySelector('.calf-chat-close').addEventListener('click', () => closeChat(true));
  chat.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    event.preventDefault();
    closeChat(true);
  });
  calf.addEventListener('keydown', event => {
    if (event.key === 'Escape' && chatOpen) {
      event.preventDefault();
      closeChat(true);
    }
  });
  input.addEventListener('input', () => {
    updateSendState();
    requestAttention();
  });
  input.addEventListener('compositionupdate', requestAttention);
  input.addEventListener('keydown', event => {
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing && event.keyCode !== 229) {
      event.preventDefault();
      if (!sendButton.disabled) form.requestSubmit();
    }
  });
  chat.querySelectorAll('.calf-chat-suggestions button').forEach(button => {
    button.addEventListener('click', () => {
      input.value = button.textContent;
      updateSendState();
      input.focus();
      requestAttention();
    });
  });
  messages.addEventListener('click', event => {
    const retry = event.target.closest('[data-calf-retry]');
    if (retry) {
      if (pendingAsks > 0) return;
      const question = retry.getAttribute('data-calf-retry') || '';
      if (question) askQuestion(question,retries.get(retry.closest('.calf-chat-answer'))||[],true);
      return;
    }
    const button = event.target.closest('[data-calf-ask]');
    if (!button) return;
    input.value = button.getAttribute('data-calf-ask') || '';
    updateSendState();
    if (pendingAsks > 0) {
      input.focus();
      return;
    }
    form.requestSubmit();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (pendingAsks > 0) return;
    if(reading)return;
    const question = input.value.trim()||(attachments.length?'请结合本项目分析所附材料。':'');
    if (!question) return;
    askQuestion(question,attachments.splice(0));showFiles();
    input.focus();
  });
  initCloud();

  const actions = document.querySelector('.top-actions');
  const importButton = document.querySelector('#import-template-button');
  if (actions && importButton) {
    const toggleButton = document.createElement('button');
    toggleButton.className = 'import-button calf-toggle-button';
    toggleButton.type = 'button';
    toggleButton.textContent = '开启项目问答';
    toggleButton.setAttribute('aria-label', toggleButton.textContent);
    toggleButton.setAttribute('aria-pressed', String(enabled));
    actions.insertBefore(toggleButton, importButton.closest('.history-split') || importButton);
    toggleButton.addEventListener('click', () => {
      enabled = !enabled;
      track.hidden = !enabled;
      toggleButton.textContent = enabled ? '关闭项目问答' : '开启项目问答';
      toggleButton.setAttribute('aria-label', toggleButton.textContent);
      toggleButton.setAttribute('aria-pressed', String(enabled));
      hovered = false;
      keyboardFocused = false;
      calf.classList.remove('is-hovered');
      if (!enabled) closeChat(); else openChat();
      if (enabled && pointerX !== null) {
        updateTarget();
        x = targetX;
        visible = true;
        calf.classList.toggle('is-visible', ready);
      }
    });
  }

  addEventListener('pointermove', event => {
    if (event.pointerType === 'touch') return;
    pointerX = event.clientX;
    if (!enabled || hovered || keyboardFocused || chatOpen) return;
    updateTarget();
    if (!visible) {
      x = Math.max(0, Math.min(maxPosition(), targetX - 48));
      visible = true;
      calf.classList.toggle('is-visible', ready);
    }
  }, { passive: true });
  addEventListener('resize', () => {
    targetX = Math.min(targetX, maxPosition());
    x = Math.min(x, maxPosition());
    if (matchMedia('(max-width: 600px)').matches) closeChat();
    if (chatFloating && !chat.hidden) applyChatRect(currentChatRect());
  }, { passive: true });

  const drawFrame = (atlas, frame, interactive) => {
    const key = `${interactive ? 'interaction' : 'running'}-${frame}`;
    if (key === previousFrame) return;
    context.clearRect(0, 0, frameWidth, frameHeight);
    context.drawImage(atlas,
      (frame % columns) * frameWidth, Math.floor(frame / columns) * frameHeight,
      frameWidth, frameHeight, 0, 0, frameWidth, frameHeight);
    previousFrame = key;
    // The supplied eating video faces left. The running atlas faces right.
    canvas.style.transform = `translateY(${interactive ? 5 : 0}px) scaleX(${interactive ? -direction : direction})`;
    calf.classList.toggle('uses-interaction-art', interactive);
  };
  const animate = time => {
    const elapsed = previousTime ? Math.min(time - previousTime, 64) : 0;
    previousTime = time;
    if (enabled && visible) {
      const interacting = hovered || keyboardFocused || chatOpen;
      const dx = targetX - x;
      if (mode !== 'attention') {
        setMode(interacting ? 'grazing' : Math.abs(dx) > 4 ? 'running' : 'idle');
      }
      if (!interacting && mode !== 'attention') {
        x += dx * (1 - Math.pow(1 - 0.006, elapsed / (1000 / 60)));
        if (mode === 'running') direction = dx < 0 ? -1 : 1;
      }
      calf.style.transform = `translate3d(${x}px,0,0)`;
      if (mode !== 'idle') animationTime += elapsed;
      let frame = 0;
      const interactive = interactionReady && (mode === 'grazing' || mode === 'attention');
      if (mode === 'attention') {
        const step = elapsed * framesPerSecond / 1000;
        if (attentionPhase === 'raising') {
          attentionFrame += step;
          if (attentionFrame >= HOLD_START) {
            attentionFrame = HOLD_START;
            attentionPhase = 'holding';
            // 抬头到位后才开始计算停顿：保证完整的眨眼/嚼草循环能播放完
            attentionUntil = time + attentionHoldDuration;
          }
        } else if (attentionPhase === 'holding') {
          attentionFrame += step;
          if (attentionFrame >= HOLD_END + 1) {
            if (time >= attentionUntil) {
              // 完整循环播完后从抬头末帧平滑低头
              attentionFrame = LOWER_START;
              attentionPhase = 'lowering';
            } else {
              attentionFrame = HOLD_START + ((attentionFrame - HOLD_START) % (HOLD_END - HOLD_START + 1));
            }
          }
        } else {
          // A new click / keystroke during lowering reverses it smoothly into the pause.
          if (time < attentionUntil) {
            attentionFrame -= step;
            if (attentionFrame <= HOLD_END) {
              attentionFrame = HOLD_END;
              attentionPhase = 'holding';
              attentionUntil = time + attentionHoldDuration;
            }
          } else {
            attentionFrame += step;
            if (attentionFrame >= LOWER_END + 1) {
              setMode('grazing');
              attentionFrame = RAISE_START;
            }
          }
        }
        frame = Math.max(0, Math.min(LOWER_END, Math.floor(attentionFrame)));
      } else if (mode === 'grazing') {
        // Head-down chewing only. The pause frames are never part of this loop.
        frame = GRAZE_START + Math.floor(animationTime * framesPerSecond / 1000) % (GRAZE_END - GRAZE_START + 1);
      } else if (mode === 'running') {
        frame = Math.floor(animationTime * framesPerSecond / 1000) % 51;
      }
      if (interactive) drawFrame(interactionAtlas, frame, true);
      else if (ready) drawFrame(runningAtlas, mode === 'running' ? frame : 0, false);
    }
    requestAnimationFrame(animate);
  };
  requestAnimationFrame(animate);
})();

