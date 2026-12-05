'use strict';

const people = { bashir: 'Bashir', rozhin: 'Rozhin' };
const dataRoot = new URL('../data/', document.baseURI);

function renderMedia(bubble, media) {
  const parts = typeof media.path === 'string' ? media.path.split('/') : [];
  if (parts.length < 2 || parts[0] !== 'media' || parts.some(part => !part || part === '.' || part === '..' || part.includes('\\'))) return;
  const url = new URL(parts.map(encodeURIComponent).join('/'), dataRoot);
  const label = media.label || parts.at(-1);
  if (media.type === 'image') {
    const image = document.createElement('img');
    image.className = 'attachment';
    image.src = url;
    image.alt = label;
    image.loading = 'lazy';
    bubble.append(image);
    return;
  }
  if (media.type === 'audio' || media.type === 'video') {
    const player = document.createElement(media.type);
    player.className = 'attachment';
    player.src = url;
    player.controls = true;
    player.preload = 'none';
    player.setAttribute('aria-label', label);
    if (media.type === 'video') player.playsInline = true;
    bubble.append(player);
  }
  const link = document.createElement('a');
  link.className = 'attachment file-link';
  link.href = url;
  link.download = parts.at(-1);
  link.textContent = label;
  bubble.append(link);
}

const profileButton = document.getElementById('profiles-button');
profileButton.addEventListener('click', () => document.getElementById('profiles-dialog').showModal());
document.querySelectorAll('dialog').forEach(dialog => {
  dialog.querySelector('.close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', event => { if (event.target === dialog) dialog.close(); });
});

async function loadDiary() {
  const status = document.getElementById('load-status');
  try {
    const response = await fetch(new URL('../github-test.txt', document.baseURI), { cache: 'no-cache' });
    if (!response.ok) throw new Error('Memory data could not be loaded');
    const data = await response.json();
    if (data.version !== 1 || !Array.isArray(data.memories)) throw new Error('Invalid memory data');
    if (!data.memories.length) {
      status.textContent = 'هنوز خاطره‌ای به دفترچه اضافه نشده است.';
      return;
    }
    startDiary(data.memories);
    document.getElementById('index-button').disabled = false;
  } catch (error) {
    console.error(error);
    status.textContent = location.protocol === 'file:'
      ? 'برای بارگذاری خاطره‌ها، دفترچه را از طریق یک وب‌سرور باز کنید.'
      : 'فایل خاطره‌ها باز نشد. ساختار و مسیر فایل داده را بررسی کنید.';
  }
}

function startDiary(memories) {
  const get = id => document.getElementById(id);
  const thread = get('thread');
  const conversation = document.querySelector('.conversation');
  const indexDialog = get('index-dialog');
  const search = get('search');
  const indexList = get('index-list');
  const previous = get('previous');
  const next = get('next');
  const jump = get('jump');
  const number = new Intl.NumberFormat('fa-IR');
  const dates = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const fullDates = new Intl.DateTimeFormat('fa-IR-u-ca-persian', { year: 'numeric', month: 'long', day: 'numeric', timeZone: 'UTC' });
  const times = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit', timeZone: 'UTC' });
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const viewedKey = id => 'chat-diary-viewed:' + id;
  const viewedInSession = new Set();

  function markViewed(id) {
    viewedInSession.add(id);
    try { localStorage.setItem(viewedKey(id), '1'); } catch { /* Continue for this session. */ }
  }

  function wasViewed(id) {
    if (viewedInSession.has(id)) return true;
    try { return localStorage.getItem(viewedKey(id)) === '1'; } catch { return false; }
  }

  const releaseStart = Date.parse('2026-12-05T06:13:21.673Z');
  const dayMs = 86_400_000;
  const releaseAt = index => releaseStart + Math.max(0, Math.ceil((index + 1 - 31) / 10)) * dayMs;
  const isLocked = index => index >= 31 && Date.now() < releaseAt(index);
  const clockNumber = new Intl.NumberFormat('fa-IR', { minimumIntegerDigits: 2, useGrouping: false });

  let current = 0;
  let currentMessages;
  let highlighted;

  const messagesById = new Map(
    memories.flatMap((memory, memoryIndex) => memory.messages
      .filter(message => message.id)
      .map(message => [message.id, { message, memoryIndex }]))
  );

  function element(tag, className, value) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (value !== undefined) node.textContent = value;
    return node;
  }

  function icon(name) {
    const namespace = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(namespace, 'svg');
    const use = document.createElementNS(namespace, 'use');
    svg.setAttribute('aria-hidden', 'true');
    use.setAttribute('href', '#' + name);
    svg.append(use);
    return svg;
  }

  function formatDay(day, format = dates) {
    return format.format(new Date(day + 'T00:00:00Z'));
  }

  function goToReply(id, memoryIndex) {
    if (isLocked(memoryIndex)) return;
    if (memoryIndex !== current) selectMemory(memoryIndex);
    const target = get('message-' + id);
    if (!target) return;
    highlighted?.classList.remove('highlight');
    target.classList.add('highlight');
    highlighted = target;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    setTimeout(() => target.classList.remove('highlight'), 2100);
  }

  function renderMessage(message, prior, date, index) {
    const outgoing = message.from === 'bashir';
    const bubble = element('article', 'message');
    bubble.tabIndex = -1;
    bubble.dataset.position = String(index);
    if (message.id) bubble.id = 'message-' + message.id;
    bubble.setAttribute('aria-label', people[message.from]);
    if (outgoing) bubble.classList.add('out');
    if (outgoing && (current > 0 || index >= 12)) bubble.classList.add('rose');
    if (prior?.from !== message.from) bubble.classList.add('new-run');

    const localMessage = message.reply && currentMessages.get(message.reply);
    const reference = localMessage ? { message: localMessage, memoryIndex: current } : messagesById.get(message.reply);
    const quote = reference && isLocked(reference.memoryIndex) ? null : reference?.message || message.quote;
    if (quote) {
      const box = element(reference ? 'button' : 'div', 'quote');
      if (reference) {
        box.type = 'button';
        box.addEventListener('click', () => goToReply(message.reply, reference.memoryIndex));
      }
      const excerpt = element('span', 'quote-preview', quote.text);
      excerpt.dir = 'auto';
      box.append(element('strong', '', people[quote.from]), excerpt);
      bubble.append(box);
    }

    const body = element('div', 'thread-body');
    const text = element('bdi', 'message-text', message.text);
    const datetime = date + 'T' + message.time;
    const displayTime = message.time ? times.format(new Date(datetime + 'Z')) : '';
    const metadata = element('span', 'metadata');
    const time = element('time', '', (message.edited ? 'edited ' : '') + displayTime);
    if (message.time) {
      time.dateTime = datetime;
      metadata.append(time);
    }
    if (outgoing && message.read === true) {
      const checked = element('span');
      checked.setAttribute('aria-label', 'دیده‌شده');
      checked.append(icon('check'));
      metadata.append(checked);
    }
    if (outgoing && message.read === false) {
      const check = element('span', '', '✓');
      check.setAttribute('aria-label', 'ارسال‌شده');
      metadata.append(check);
    }
    for (const media of message.media || []) renderMedia(bubble, media);
    body.append(text, metadata);
    bubble.append(body);
    if (message.reactions?.length) {
      const reactions = element('div', 'reactions');
      for (const { emoji, count } of message.reactions) {
        reactions.append(element('span', '', emoji + (count > 1 ? ' ' + number.format(count) : '')));
      }
      bubble.append(reactions);
    }
    return bubble;
  }

  function updateJump() {
    jump.hidden = conversation.scrollHeight - conversation.scrollTop - conversation.clientHeight < 110;
  }

  function selectMemory(index) {
    if (index < 0 || index >= memories.length || isLocked(index)) return;
    current = index;
    const memory = memories[index];
    currentMessages = new Map(memory.messages.map(message => [message.id, message]));
    if (location.hash !== '#' + memory.id) history.replaceState(null, '', '#' + memory.id);
    const groups = document.createDocumentFragment();
    let date;
    let section;
    let prior;
    memory.messages.forEach((message, position) => {
      const day = message.date || memory.date;
      if (day !== date) {
        date = day;
        prior = null;
        section = element('section', 'date-group');
        const label = element('time', 'date', formatDay(day));
        label.dateTime = day;
        section.append(label);
        groups.append(section);
      }
      section.append(renderMessage(message, prior, day, position));
      prior = message;
    });
    thread.replaceChildren(groups);
    markViewed(memory.id);
    conversation.setAttribute('aria-label', 'گفت‌وگو، ' + memory.title);
    conversation.scrollTop = 0;
    get('active-title').textContent = memory.title;
    get('counter').textContent = number.format(index + 1) + ' از ' + number.format(memories.length);
    previous.disabled = index === 0;
    next.disabled = index === memories.length - 1 || isLocked(index + 1);
    updateJump();
  }

  function normalizeSearch(value) {
    return String(value || '').toLocaleLowerCase('fa').replaceAll('ي', 'ی').replaceAll('ك', 'ک')
      .replace(/[\u064b-\u065f\u0670\u200c\u200d\u0640]/g, '').replace(/\s+/g, ' ').trim();
  }

  function openSearchResult(memoryIndex, position) {
    if (isLocked(memoryIndex)) return;
    indexDialog.close();
    selectMemory(memoryIndex);
    if (position === null) return;
    const target = thread.querySelector('[data-position="' + position + '"]');
    if (!target) return;
    highlighted?.classList.remove('highlight');
    highlighted = target;
    target.classList.add('highlight');
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: 'center', behavior: reducedMotion.matches ? 'instant' : 'smooth' });
    setTimeout(() => target.classList.remove('highlight'), 2100);
  }

  function renderIndex() {
    const query = normalizeSearch(search.value);
    const rows = document.createDocumentFragment();
    indexList.classList.toggle('search-results', Boolean(query));
    let count = 0;
    memories.forEach((memory, index) => {
      const date = formatDay(memory.date, fullDates);
      if (isLocked(index)) {
        if (!query) rows.append(renderLockedCard(memory, index, date));
        return;
      }
      if (query) {
        const titleMatches = normalizeSearch(memory.title + ' ' + date + ' ' + memory.date).includes(query);
        const matches = memory.messages.map((message, position) => ({ message, position }))
          .filter(({ message }) => normalizeSearch(message.text).includes(query));
        if (titleMatches && matches.length === 0) {
          matches.push({ message: null, position: null });
        }
        matches.forEach(({ message, position }) => {
          const button = element('button', 'search-result');
          button.type = 'button';
          const meta = element('small', 'result-meta', number.format(index + 1) + ' · ' + date);
          button.append(element('strong', '', memory.title), meta);
          if (message) {
            const excerpt = element('span', 'result-excerpt', message.text);
            excerpt.dir = 'auto';
            button.append(element('small', 'result-sender', people[message.from]), excerpt);
          }
          button.addEventListener('click', () => openSearchResult(index, position));
          rows.append(button);
          count++;
        });
        return;
      }
      const button = element('button');
      button.type = 'button';
      button.setAttribute('aria-current', String(index === current));
      if (memory.id === '2025-03-23-187787') button.classList.add('special-memory');
      if (wasViewed(memory.id)) {
        button.classList.add('viewed');
        button.setAttribute('aria-label', memory.title + '، دیده‌شده');
      }
      const dateNode = element('small', '', date);
      dateNode.dir = 'rtl';
      button.append(element('span', 'memory-number', number.format(index + 1)), element('strong', '', memory.title), dateNode);
      button.addEventListener('click', () => openSearchResult(index, null));
      rows.append(button);
    });
    if (query && count) rows.prepend(element('p', 'result-count', number.format(count) + ' نتیجه'));
    if (!rows.childElementCount) rows.append(element('p', 'empty', 'نتیجه‌ای پیدا نشد.'));
    indexList.replaceChildren(rows);
    updateCountdowns();
  }

  conversation.addEventListener('scroll', updateJump, { passive: true });
  window.addEventListener('resize', updateJump);
  jump.addEventListener('click', () => conversation.scrollTo({
    top: conversation.scrollHeight, behavior: reducedMotion.matches ? 'instant' : 'smooth',
  }));
  previous.addEventListener('click', () => selectMemory(current - 1));
  next.addEventListener('click', () => selectMemory(current + 1));
  get('index-button').addEventListener('click', () => {
    search.value = '';
    renderIndex();
    indexDialog.showModal();
    indexList.querySelector('[aria-current="true"]')?.focus();
  });
  search.addEventListener('input', renderIndex);

  function renderLockedCard(memory, index, date) {
    const card = element('div', 'locked-card');
    card.setAttribute('role', 'group');
    card.setAttribute('aria-label', 'خاطرهٔ ' + number.format(index + 1) + '، قفل‌شده');
    const preview = element('div', 'locked-preview');
    preview.setAttribute('aria-hidden', 'true');
    preview.append(element('span', 'memory-number', number.format(index + 1)), element('strong', '', memory.title), element('small', '', date));
    const status = element('div', 'locked-status');
    status.append(icon('lock'), element('span', 'unlock-label'), element('span', 'unlock-clock'));
    card.dataset.releaseAt = String(releaseAt(index));
    card.append(preview, status);
    return card;
  }

  function updateCountdowns() {
    for (const card of indexList.querySelectorAll('[data-release-at]')) {
      const seconds = Math.max(0, Math.ceil((Number(card.dataset.releaseAt) - Date.now()) / 1000));
      const hours = Math.floor(seconds / 3600);
      const label = hours ? 'تا ' + number.format(Math.ceil(seconds / 3600)) + ' ساعت دیگر' : 'کمتر از یک ساعت';
      card.querySelector('.unlock-label').textContent = label;
      card.querySelector('.unlock-clock').textContent = [hours, Math.floor(seconds / 60) % 60, seconds % 60].map(value => clockNumber.format(value)).join(':');
    }
  }

  function showFromHash() {
    const index = Math.max(0, memories.findIndex(memory => '#' + memory.id === location.hash));
    selectMemory(isLocked(index) ? current : index);
  }
  let openCount = memories.filter((_, index) => !isLocked(index)).length;
  setInterval(() => {
    const count = memories.filter((_, index) => !isLocked(index)).length;
    if (count !== openCount) {
      openCount = count;
      next.disabled = current === memories.length - 1 || isLocked(current + 1);
      if (indexDialog.open) renderIndex();
    } else if (indexDialog.open) {
      updateCountdowns();
    }
  }, 1000);
  window.addEventListener('hashchange', showFromHash);
  showFromHash();
}

loadDiary();
