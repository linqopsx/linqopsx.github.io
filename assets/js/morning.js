(() => {
  const themeButton = document.querySelector('.morning-theme-toggle');
  const themeMenu = document.querySelector('#mode-toggle + .dropdown-menu');
  const modeToggle = document.querySelector('#mode-toggle');

  if (themeButton && (themeMenu || modeToggle)) {
    const updateButton = () => {
      const isDark = document.documentElement.dataset.bsTheme === 'dark';
      themeButton.setAttribute('aria-pressed', String(isDark));
      themeButton.setAttribute('aria-label', isDark ? '切换浅色主题' : '切换深色主题');
    };
    new MutationObserver(updateButton).observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-bs-theme']
    });
    themeButton.addEventListener('click', () => {
      const next = document.documentElement.dataset.bsTheme === 'dark' ? 'light' : 'dark';
      const menuBtn = themeMenu?.querySelector(`button[data-theme-mode="${next}"]`);
      if (menuBtn) {
        menuBtn.click();
      } else if (modeToggle) {
        modeToggle.click();
      }
    });
    updateButton();
    themeButton.hidden = false;
  }

  const currentPath = location.pathname.replace(/\/+$/, '') || '/';
  const isExploreOrPost = /\/(archives|categories|tags|posts)(\/|$)/.test(currentPath);
  document.querySelectorAll('.morning-navigation nav a, .ios-mobile-tabbar a').forEach(link => {
    const linkPath = new URL(link.href, location.origin).pathname.replace(/\/+$/, '') || '/';
    if (linkPath === currentPath || (isExploreOrPost && /\/archives$/.test(linkPath))) {
      link.setAttribute('aria-current', 'page');
    }
  });

  // POETIZE-style Typewriter Poetry in Hero
  const tw = document.querySelector('[data-typewriter]');
  if (tw && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const lines = [
      tw.textContent,
      '山高水长，把一路学到的东西慢慢写下来。',
      '代码是写给机器的逻辑，笔记是留给自己的光。',
      '保持好奇，认真折腾，慢慢成长。'
    ];
    let lineIdx = 0;
    let charIdx = lines[0].length;
    let deleting = false;
    const step = () => {
      const current = lines[lineIdx];
      if (!deleting) {
        if (charIdx < current.length) {
          charIdx += 1;
          tw.textContent = current.slice(0, charIdx);
          setTimeout(step, 85);
        } else {
          deleting = true;
          setTimeout(step, 2600);
        }
      } else if (charIdx > 0) {
        charIdx -= 1;
        tw.textContent = current.slice(0, charIdx);
        setTimeout(step, 42);
      } else {
        deleting = false;
        lineIdx = (lineIdx + 1) % lines.length;
        setTimeout(step, 400);
      }
    };
    setTimeout(step, 2400);
  }

  // Site Running Days in Footer
  const uptime = document.querySelector('[data-site-uptime]');
  if (uptime) {
    const start = new Date(`${uptime.dataset.siteUptime}T00:00:00+08:00`);
    const days = Math.max(1, Math.floor((Date.now() - start.getTime()) / 86400000) + 1);
    uptime.textContent = `本站已安静运行 ${days} 天`;
  }

  const dialog = document.querySelector('#lec-command');
  if (dialog) {
    const input = dialog.querySelector('input');
    const list = dialog.querySelector('#command-list');
    const template = dialog.querySelector('template').content;
    const [clock, article] = [...template.children].filter(el => el.localName === 'svg');
    const storageKey = 'lec-recent:' + dialog.dataset.posts;
    let recent = [];
    let posts;
    let loading = false;
    let previouslyFocused;
    let options = [];
    let selected = -1;

    function localPost(item) {
      if (typeof item?.title !== 'string' || typeof item.url !== 'string' ||
          !item.url.startsWith(dialog.dataset.posts)) return false;
      const url = new URL(item.url, location.origin);
      return url.origin === location.origin && url.pathname.startsWith(dialog.dataset.posts);
    }

    function recordVisit() {
      try {
        const saved = JSON.parse(localStorage.getItem(storageKey));
        if (Array.isArray(saved)) recent = saved.filter(localPost).slice(0, 5);
        if (location.pathname.startsWith(dialog.dataset.posts)) {
          const title = document.querySelector('main h1')?.textContent.trim() || document.title;
          const url = location.pathname;
          recent = [{ title, url }, ...recent.filter(item => item.url !== url)].slice(0, 5);
          localStorage.setItem(storageKey, JSON.stringify(recent));
        }
      } catch {
        // Browsing still works with blocked storage or a damaged history.
      }
    }
    if (document.prerendering) document.addEventListener('prerenderingchange', recordVisit);
    else recordVisit();

    const cmdHighlight = document.createElement('div');
    cmdHighlight.className = 'command-highlight';
    cmdHighlight.setAttribute('aria-hidden', 'true');

    function moveCmdHighlight(item, instant) {
      if (!item) {
        cmdHighlight.style.opacity = '0';
        return;
      }
      const y = item.offsetTop;
      const h = item.offsetHeight;
      if (!h) return;
      if (instant) {
        cmdHighlight.style.transition = 'none';
        cmdHighlight.style.height = h + 'px';
        cmdHighlight.style.transform = `translate3d(0, ${y}px, 0)`;
        cmdHighlight.style.opacity = '1';
        cmdHighlight.getBoundingClientRect();
        cmdHighlight.style.transition = '';
      } else {
        cmdHighlight.style.height = h + 'px';
        cmdHighlight.style.transform = `translate3d(0, ${y}px, 0)`;
        cmdHighlight.style.opacity = '1';
      }
    }

    function select(index, shouldScroll = true, instant = false) {
      if (!options[index]) return;
      options[selected]?.setAttribute('aria-selected', 'false');
      selected = index;
      const item = options[index];
      item.setAttribute('aria-selected', 'true');
      input.setAttribute('aria-activedescendant', item.id);
      moveCmdHighlight(item, instant);
      if (shouldScroll) item.scrollIntoView({ block: 'nearest' });
    }

    function highlight(node, value, query) {
      const lower = value.toLowerCase();
      let start = 0;
      for (let i = lower.indexOf(query); i !== -1; i = lower.indexOf(query, start)) {
        const mark = document.createElement('mark');
        node.append(value.slice(start, i));
        start = i + query.length;
        mark.textContent = value.slice(i, start);
        node.append(mark);
      }
      node.append(value.slice(start));
    }

    function render() {
      const query = input.value.trim().toLowerCase();
      const fragment = document.createDocumentFragment();
      function label(text) {
        const el = document.createElement('div');
        el.className = 'command-label';
        el.textContent = text;
        fragment.append(el);
      }
      function row(item, detail = '') {
        const link = document.createElement('a');
        link.href = item.url;
        const text = document.createElement('span');
        if (!query) text.textContent = item.title;
        else highlight(text, item.title, query);
        if (detail) {
          const small = document.createElement('small');
          const at = detail.toLowerCase().indexOf(query);
          const start = Math.max(0, at - 18);
          highlight(small, (start ? '…' : '') + detail.slice(start, start + 90 + query.length), query);
          text.append(small);
        }
        link.append((query ? article : clock).cloneNode(true), text);
        fragment.append(link);
      }
      if (!query) {
        label('快捷跳转');
        template.querySelectorAll('a').forEach(link => fragment.append(link.cloneNode(true)));
        label('最近访问');
        if (!recent.length) label('还没有访问过文章');
        recent.forEach(item => row(item));
      } else if (!posts) {
        label(loading ? '正在加载文章…' : '索引加载失败，请重新打开搜索重试');
      } else {
        for (const post of posts) {
          const detail = [post.categories, post.tags, post.description, post.content]
            .find(value => value && value.toLowerCase().includes(query));
          if (detail || post.title.toLowerCase().includes(query)) row(post, detail || post.content);
        }
        if (!fragment.childElementCount) {
          const img = new Image(52, 52);
          img.src = dialog.dataset.emptyEmoji;
          img.alt = '';
          fragment.append(img);
          label('没有找到相关文章，换个关键词试试');
        }
      }
      list.replaceChildren(cmdHighlight, fragment);
      list.scrollTop = 0;
      options = [...list.querySelectorAll('a')];
      options.forEach((link, i) => {
        link.id = 'command-option-' + i;
        link.dataset.cmdIndex = String(i);
        link.tabIndex = -1;
        link.setAttribute('role', 'option');
        link.setAttribute('aria-selected', 'false');
      });
      selected = -1;
      input.removeAttribute('aria-activedescendant');
      if (options.length) select(0, false, true);
      else moveCmdHighlight(null, true);
    }

    async function preloadSearchIndex() {
      if (posts || loading) return;
      loading = true;
      try {
        const response = await fetch(dialog.dataset.searchUrl);
        if (!response.ok) throw new Error(String(response.status));
        posts = (await response.json()).filter(localPost);
      } catch (error) {
        console.warn('搜索索引加载失败', error);
      } finally {
        loading = false;
        if (dialog.open && input.value.trim()) render();
      }
    }

    function blockOutsideWheel(e) {
      if (dialog.open && !list.contains(e.target)) e.preventDefault();
    }

    function openCommand() {
      if (dialog.open) return;
      document.querySelector('#lec-toc-drawer[open]')?.close();
      const menu = document.querySelector('.explore-dropdown-menu:not([hidden])');
      if (menu) {
        const trigger = menu.closest('.explore-dropdown')?.querySelector('.explore-dropdown-trigger');
        trigger?.setAttribute('aria-expanded', 'false');
        if (menu.contains(document.activeElement)) trigger?.focus({ preventScroll: true });
        menu.hidden = true;
      }
      previouslyFocused = document.activeElement;
      const topSearch = document.getElementById('search-input');
      if (topSearch) topSearch.value = '';
      input.value = '';
      render();
      dialog.showModal();
      if (options[selected]) moveCmdHighlight(options[selected], true);
      input.focus({ preventScroll: true });
      window.addEventListener('wheel', blockOutsideWheel, { passive: false });
      preloadSearchIndex();
    }

    list.addEventListener('pointerover', e => {
      const link = e.target.closest('a[data-cmd-index]');
      if (!link) return;
      const idx = Number(link.dataset.cmdIndex);
      if (Number.isInteger(idx) && idx !== selected) select(idx, false, false);
    });

    input.addEventListener('input', render);
    dialog.querySelector('button').onclick = () => dialog.close();
    dialog.addEventListener('click', e => {
      if (e.target === dialog || e.target.closest('a')) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (dialog.open) return;
      window.removeEventListener('wheel', blockOutsideWheel);
      const topSearch = document.getElementById('search-input');
      if (topSearch) topSearch.value = '';
      if (!document.querySelector('#lec-toc-drawer[open]')) {
        previouslyFocused?.focus?.({ preventScroll: true });
      }
    });
    const searchHoverHost = document.getElementById('search');
    if (searchHoverHost) {
      searchHoverHost.addEventListener('pointerenter', preloadSearchIndex, { once: true });
    }
    document.addEventListener('mousedown', e => {
      if (e.target.closest('#search, #search-trigger')) e.preventDefault();
    });
    document.addEventListener('click', e => {
      if (!e.target.closest('#search, #search-input, #search-trigger')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openCommand();
    }, true);
    document.addEventListener('keydown', e => {
      if (e.isComposing) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        if (!e.repeat) dialog.open ? dialog.close() : openCommand();
      } else if (e.target.id === 'search-input' && ['Enter', ' '].includes(e.key)) {
        e.preventDefault();
        openCommand();
      } else if (dialog.open && e.key === 'Escape') {
        e.preventDefault();
        dialog.close();
      } else if (e.target === input && options.length) {
        if (e.key === 'Enter') {
          e.preventDefault();
          options[selected].click();
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault();
          select((selected + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length);
        }
      }
    }, true);
  }

  // LEC-UI L2 Non-Blocking Hardware Toast (hover-pause, aria-live)
  let toastEl = null;
  let toastTimer = null;
  let toastRemaining = 2400;
  let toastStart = 0;

  window.showLecToast = function showLecToast(message) {
    if (!message) return;
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'lec-toast';
      toastEl.setAttribute('role', 'status');
      toastEl.setAttribute('aria-live', 'polite');
      toastEl.addEventListener('mouseenter', () => {
        if (toastTimer) {
          clearTimeout(toastTimer);
          toastTimer = null;
          toastRemaining = Math.max(600, toastRemaining - (Date.now() - toastStart));
        }
      });
      toastEl.addEventListener('mouseleave', () => {
        if (toastEl.classList.contains('is-open')) {
          toastStart = Date.now();
          toastTimer = setTimeout(() => toastEl.classList.remove('is-open'), toastRemaining);
        }
      });
      toastEl.addEventListener('click', () => {
        clearTimeout(toastTimer);
        toastEl.classList.remove('is-open');
      });
      document.body.append(toastEl);
    }
    toastEl.innerHTML = `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"/></svg><span></span>`;
    toastEl.querySelector('span').textContent = String(message);
    clearTimeout(toastTimer);
    toastRemaining = 2400;
    toastStart = Date.now();
    requestAnimationFrame(() => toastEl.classList.add('is-open'));
    toastTimer = setTimeout(() => toastEl.classList.remove('is-open'), toastRemaining);
  };

  // Capture before ClipboardJS can synchronously change the icon.
  const pendingCopies = new WeakMap();
  document.addEventListener('click', e => {
    const button = e.target.closest('.code-header button');
    if (!button) return;
    pendingCopies.get(button)?.();
    const success = () => window.showLecToast('代码已复制');
    // ClipboardJS 2 can report success from the selection even when execCommand fails.
    const chirpy = window.ClipboardJS && document.querySelector('script[src*="/dist/post.min.js"]');
    let copyEvent;
    const recordCopy = event => { copyEvent = event; };
    if (chirpy) document.addEventListener('copy', recordCopy, true);
    const copied = () => button.matches('.success, .is-success, .copied, [data-copied="true"]') ||
      button.querySelector('.fa-check') ||
      ['data-bs-original-title', 'data-original-title', 'title', 'aria-label'].some(name => {
        const value = button.getAttribute(name);
        return value && (value === button.dataset.titleSucceed || /^(copied|复制成功|已复制)[!！]?$/i.test(value));
      });
    let successful = Boolean(copied());
    const observer = new MutationObserver(() => {
      const next = Boolean(copied());
      if (next && !successful) {
        stop();
        if (!chirpy || (copyEvent?.isTrusted && !copyEvent.defaultPrevented)) success();
      }
      successful = next;
    });
    function stop() {
      observer.disconnect();
      document.removeEventListener('copy', recordCopy, true);
      clearTimeout(timer);
      pendingCopies.delete(button);
    }
    const timer = setTimeout(stop, 1200);
    pendingCopies.set(button, stop);
    observer.observe(button, { attributes: true, childList: true, subtree: true });

    // Chirpy delegates to ClipboardJS on body. Allow synchronous handlers first.
    if (chirpy) return;
    setTimeout(async () => {
      if (pendingCopies.get(button) !== stop || e.defaultPrevented || successful) return;
      const block = button.closest('.code-header').nextElementSibling;
      const code = block?.querySelector('.rouge-code') || block?.querySelector('code');
      if (!code || !navigator.clipboard?.writeText) return;
      stop();
      try {
        await navigator.clipboard.writeText(code.textContent);
        success();
      } catch {
        window.showLecToast('复制失败，请手动复制');
      }
    }, 0);
  }, true);

  document.addEventListener('click', e => {
    const linkCopy = e.target.closest('#copy-link');
    if (linkCopy) {
      window.showLecToast('文章链接已复制');
    }
  });

  // Share one frame between scroll edges and article progress.
  const doc = document.documentElement;
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const desktop = matchMedia('(min-width: 1200px)');
  const back = document.getElementById('back-to-top');
  if (back) {
    back.setAttribute('aria-label', '返回顶部');
    if (!back.querySelector('svg')) {
      back.insertAdjacentHTML('beforeend', '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21V3m-8 8 8-8 8 8"/></svg>');
    }
  }
  let ring;
  const bar = document.body.classList.contains('morning-post') ? document.createElement('div') : null;
  if (bar) {
    back?.insertAdjacentHTML('beforeend', '<svg class="lec-progress-ring" viewBox="0 0 44 44" aria-hidden="true"><circle cx="22" cy="22" r="20" pathLength="100" stroke-dasharray="100" stroke-dashoffset="100"/></svg>');
    ring = back?.querySelector('.lec-progress-ring circle');
    const toc = document.querySelector('#toc-wrapper #toc');
    if (toc) setupToc(toc);
    for (const wrapper of document.querySelectorAll('.content .table-wrapper')) {
      function updateEdges() {
        const remaining = wrapper.scrollWidth - wrapper.clientWidth - wrapper.scrollLeft;
        wrapper.classList.toggle('lec-fade-left', wrapper.scrollLeft > 1);
        wrapper.classList.toggle('lec-fade-right', remaining > 1);
      }
      wrapper.addEventListener('scroll', updateEdges, { passive: true });
      if (window.ResizeObserver) {
        const resize = new ResizeObserver(updateEdges);
        resize.observe(wrapper);
        if (wrapper.firstElementChild) resize.observe(wrapper.firstElementChild);
      }
      updateEdges();
    }
    bar.className = 'lec-read-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.append(bar);
  }
  let ticking = false;
  function updateProgress() {
    ticking = false;
    const max = doc.scrollHeight - window.innerHeight;
    const top = String(window.scrollY <= 12);
    const bottom = String(max - window.scrollY <= 24);
    if (doc.dataset.scrollTop !== top) doc.dataset.scrollTop = top;
    if (doc.dataset.scrollBottom !== bottom) doc.dataset.scrollBottom = bottom;
    if (bar) {
      const ratio = Math.min(1, Math.max(0, window.scrollY / Math.max(1, max)));
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
      if (ring) ring.style.strokeDashoffset = (100 * (1 - ratio)).toFixed(2);
    }
  }
  function scheduleProgress() {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(updateProgress);
  }
  window.addEventListener('scroll', scheduleProgress, { passive: true });
  window.addEventListener('resize', scheduleProgress);
  if (window.ResizeObserver) new ResizeObserver(scheduleProgress).observe(document.body);
  updateProgress();

  function setupToc(toc) {
    const popup = document.getElementById('toc-popup-content');
    const marker = document.createElement('span');
    marker.className = 'lec-toc-indicator';
    marker.setAttribute('aria-hidden', 'true');
    let fab, drawer, nav, frame;
    const behavior = () => reducedMotion.matches ? 'instant' : 'smooth';

    function createDrawer() {
      fab = document.createElement('button');
      fab.type = 'button';
      fab.className = 'lec-toc-fab';
      fab.setAttribute('aria-label', '文章目录');
      fab.setAttribute('aria-expanded', 'false');
      fab.setAttribute('aria-haspopup', 'dialog');
      fab.setAttribute('aria-controls', 'lec-toc-drawer');
      fab.innerHTML = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 6h.1M4 12h.1M4 18h.1M9 6h12M9 12h12M9 18h12"/></svg>';
      drawer = document.createElement('dialog');
      drawer.id = 'lec-toc-drawer';
      drawer.className = 'lec-toc-drawer';
      drawer.setAttribute('role', 'dialog');
      drawer.setAttribute('aria-modal', 'true');
      drawer.setAttribute('aria-label', '文章目录');
      drawer.innerHTML = '<div><strong>文章目录</strong><button type="button" autofocus aria-label="关闭目录">×</button></div><nav aria-label="文章章节"></nav>';
      nav = drawer.querySelector('nav');
      document.body.append(fab, drawer);
      fab.onclick = () => {
        if (dialog?.open) dialog.close();
        mirror();
        drawer.showModal();
        fab.setAttribute('aria-expanded', 'true');
        nav.querySelector('[aria-current]')?.scrollIntoView({ block: 'center', behavior: 'instant' });
      };
      drawer.onclose = () => {
        if (drawer.open) return;
        fab.setAttribute('aria-expanded', 'false');
        if (!fab.hidden && !dialog?.open) fab.focus({ preventScroll: true });
      };
      drawer.onclick = event => {
        if (event.target.closest('button')) drawer.close();
        if (event.target === drawer) {
          const rect = drawer.getBoundingClientRect();
          if (event.clientY < rect.top || event.clientX < rect.left || event.clientX > rect.right) drawer.close();
        }
        const link = event.target.closest('a');
        if (!link) return;
        drawer.close();
        const heading = document.getElementById(decodeURIComponent(link.hash.slice(1)));
        if (!heading) return;
        event.preventDefault();
        if (location.hash !== link.hash) history.pushState(null, '', link.hash);
        heading.scrollIntoView({ behavior: behavior() });
      };
    }

    // Chirpy switches Tocbot's render target at 1200px.
    const source = () => popup?.querySelector('a[href]') ? popup : toc;
    function mirror() {
      const copy = source().cloneNode(true);
      copy.querySelectorAll('.lec-toc-indicator').forEach(node => node.remove());
      for (const item of copy.querySelectorAll('*')) {
        if (item.matches('a.is-active-link')) item.setAttribute('aria-current', 'location');
        item.removeAttribute('class');
        item.removeAttribute('id');
      }
      nav.replaceChildren(...copy.childNodes);
    }

    function sync() {
      frame = 0;
      const mobile = !desktop.matches && source().querySelectorAll('a[href]').length >= 2 &&
        typeof window.HTMLDialogElement?.prototype.showModal === 'function';
      if (mobile && !fab) createDrawer();
      document.body.classList.toggle('lec-has-drawer', mobile);
      if (fab) {
        fab.hidden = !mobile;
        if (drawer.open && !mobile) drawer.close();
        if (drawer.open && mobile) {
          const active = source().querySelector('a.is-active-link');
          for (const link of nav.querySelectorAll('a')) {
            if (link.href === active?.href) link.setAttribute('aria-current', 'location');
            else link.removeAttribute('aria-current');
          }
        }
      }
      if (!desktop.matches) return;
      const active = toc.querySelector('a.is-active-link');
      marker.hidden = !active;
      if (!active) return;
      const rect = active.getBoundingClientRect();
      const y = rect.top - toc.getBoundingClientRect().top + toc.scrollTop;
      const height = toc.clientHeight;
      if (!marker.isConnected) toc.append(marker);
      marker.style.transform = `translateY(${y}px)`;
      marker.style.height = `${rect.height}px`;
      if (toc.scrollHeight > height) {
        toc.scrollTo({ top: y + (rect.height - height) / 2, behavior: behavior() });
      }
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(sync);
    }
    const observer = new MutationObserver(schedule);
    for (const root of [toc, popup]) {
      if (root) observer.observe(root, { childList: true, subtree: true, attributeFilter: ['class'] });
    }
    toc.addEventListener('transitionend', event => {
      if (event.target.matches('.is-collapsible')) schedule();
    });
    window.addEventListener('resize', schedule);
    document.fonts?.ready.then(schedule);
    schedule();
  }

  document.getElementById('lec-command')?.classList.add('lec-cmd-dialog');
  const fine = matchMedia('(hover: hover) and (pointer: fine)');
  const reducedGlass = matchMedia('(prefers-reduced-transparency: reduce)');
  let lighting;
  function updateLighting() {
    lighting?.abort();
    if (!fine.matches || reducedMotion.matches || reducedGlass.matches) return;
    lighting = new AbortController();
    const { signal } = lighting;
    for (const shell of document.querySelectorAll('.morning-navigation, .morning-search-group, .morning-utility-group')) {
      let frame, x, y;
      function clear() {
        cancelAnimationFrame(frame);
        frame = 0;
      }
      shell.addEventListener('pointermove', event => {
        x = event.clientX;
        y = event.clientY;
        if (frame) return;
        frame = requestAnimationFrame(() => {
          frame = 0;
          const rect = shell.getBoundingClientRect();
          shell.style.setProperty('--lec-mx', `${x - rect.left}px`);
          shell.style.setProperty('--lec-my', `${y - rect.top}px`);
        });
      }, { passive: true, signal });
      shell.addEventListener('pointerleave', clear, { signal });
      signal.addEventListener('abort', clear);
    }
  }
  for (const query of [fine, reducedMotion, reducedGlass]) query.addEventListener('change', updateLighting);
  updateLighting();

  // LEC-UI Fluid Sliding Indicator for Segmented Controls & Floating Nav
  window.initLecSlider = function initLecSlider(container, activeSelector, hoverTrack = false) {
    if (!container || container.querySelector(':scope > .lec-slider-thumb')) return null;
    container.classList.add('lec-slider-host');
    const thumb = document.createElement('span');
    thumb.className = 'lec-slider-thumb';
    thumb.setAttribute('aria-hidden', 'true');
    container.prepend(thumb);

    const moveTo = (target, instant = false) => {
      if (!target) {
        thumb.style.opacity = '0';
        return;
      }
      if (instant) thumb.style.transition = 'none';
      const x = target.offsetLeft;
      const y = target.offsetTop;
      thumb.style.width = `${target.offsetWidth}px`;
      thumb.style.height = `${target.offsetHeight}px`;
      thumb.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      thumb.style.opacity = '1';
      if (instant) {
        thumb.getBoundingClientRect();
        thumb.style.transition = '';
      }
    };

    let hovered;
    let focused;
    const sync = (instant = false) => moveTo(hovered || focused || container.querySelector(activeSelector), instant);
    const refresh = () => sync(true);
    requestAnimationFrame(refresh);
    window.addEventListener('resize', refresh);
    document.fonts?.ready.then(refresh);
    if (window.ResizeObserver) {
      const observer = new ResizeObserver(refresh);
      observer.observe(container);
      container.querySelectorAll('a, button').forEach(item => observer.observe(item));
    }
    container.addEventListener('focusin', e => {
      hovered = null;
      focused = e.target.closest('a, button');
      sync();
    });
    container.addEventListener('focusout', () => {
      focused = null;
      sync();
    });
    if (hoverTrack) {
      container.addEventListener('pointerover', e => {
        hovered = e.target.closest('a, button');
        sync();
      });
      container.addEventListener('pointerleave', () => {
        hovered = null;
        sync();
      });
    }

    return { sync };
  };

  const topNav = document.querySelector('.morning-navigation nav');
  if (topNav) {
    window.initLecSlider(topNav, 'a[aria-current="page"]', true);
  }

  // Fallback Hover Prefetch (for browsers without Speculation Rules API)
  const supportsSpeculation = typeof HTMLScriptElement !== 'undefined' && HTMLScriptElement.supports?.('speculationrules');
  const saveData = navigator.connection?.saveData;
  if (!supportsSpeculation && !saveData) {
    const prefetched = new Set();
    const prefetchLink = a => {
      if (!a || !a.href || a.target === '_blank' || a.hasAttribute('download')) return;
      let u;
      try { u = new URL(a.href, location.origin); } catch { return; }
      if (u.origin !== location.origin) return;
      if (u.pathname === location.pathname && u.search === location.search) return;
      if (u.pathname.startsWith('/admin/') || u.pathname.startsWith('/assets/')) return;
      const key = u.pathname + u.search;
      if (prefetched.has(key)) return;
      prefetched.add(key);
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'document';
      link.href = u.href;
      document.head.append(link);
    };
    let hoverTimer = null;
    document.addEventListener('pointerover', e => {
      const a = e.target.closest('a[href]');
      if (!a) return;
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(() => prefetchLink(a), 80);
    }, { passive: true });
    document.addEventListener('pointerdown', e => {
      const a = e.target.closest('a[href]');
      if (a) prefetchLink(a);
    }, { passive: true });
    document.addEventListener('touchstart', e => {
      const a = e.target.closest('a[href]');
      if (a) prefetchLink(a);
    }, { passive: true });
  }

  // Top Navigation Loading Bar (delayed 90ms to avoid flicker on instant cache/prerender hits)
  let navLoader = null;
  let navLoaderTimer = null;
  const resetNavLoader = () => {
    clearTimeout(navLoaderTimer);
    if (navLoader) {
      navLoader.classList.remove('is-active');
      navLoader.style.transform = 'scaleX(0)';
    }
  };
  document.addEventListener('click', e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[href]');
    if (!a || a.target === '_blank' || a.hasAttribute('download')) return;
    let u;
    try { u = new URL(a.href, location.origin); } catch { return; }
    if (u.origin !== location.origin) return;
    if (u.pathname === location.pathname && u.search === location.search) return;
    if (u.pathname.startsWith('/admin/')) return;
    if (!navLoader) {
      navLoader = document.createElement('div');
      navLoader.className = 'lec-nav-loader';
      navLoader.setAttribute('aria-hidden', 'true');
      document.body.append(navLoader);
    }
    resetNavLoader();
    navLoaderTimer = setTimeout(() => {
      navLoader.getBoundingClientRect();
      navLoader.classList.add('is-active');
    }, 90);
  });
  window.addEventListener('pageshow', resetNavLoader);

  // Article Download Status Toast (Loading / Started / Error + Retry)
  const DOWNLOAD_EXT_RE = /\.(zip|7z|rar|tar|gz|tgz|exe|msi|dmg|pkg|appimage|deb|rpm|apk|ipa|pdf|user\.js|crx|xpi)(\.\d+)?$/i;
  function isDownloadLink(a) {
    if (!a || !a.href) return false;
    if (a.hasAttribute('download')) return true;
    try {
      const u = new URL(a.href, location.origin);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
      if (u.pathname.includes('/releases/download/')) return true;
      return DOWNLOAD_EXT_RE.test(u.pathname);
    } catch {
      return false;
    }
  }

  function extractFileName(urlStr, fallback) {
    try {
      const seg = new URL(urlStr, location.origin).pathname.split('/').filter(Boolean).pop();
      if (seg) return decodeURIComponent(seg);
    } catch {}
    return fallback || '文件';
  }

  let dlToast = null;
  let dlTimer = null;
  let dlHovering = false;
  let dlSeq = 0;

  function hideDownloadToast() {
    clearTimeout(dlTimer);
    dlHovering = false;
    dlToast.inert = true;
    dlToast.classList.remove('is-open');
  }

  function ensureDownloadToast() {
    if (dlToast) return dlToast;
    dlToast = document.createElement('div');
    dlToast.className = 'lec-dl-toast';
    dlToast.inert = true;
    dlToast.setAttribute('role', 'status');
    dlToast.setAttribute('aria-live', 'polite');
    dlToast.innerHTML =
      '<div class="lec-dl-icon" aria-hidden="true"></div>' +
      '<div class="lec-dl-body"><div class="lec-dl-title"></div><div class="lec-dl-sub"></div></div>' +
      '<div class="lec-dl-actions">' +
        '<a class="lec-dl-retry" target="_blank" rel="noopener noreferrer" hidden>重试</a>' +
        '<button type="button" class="lec-dl-close" aria-label="关闭下载提示">×</button>' +
      '</div>';
    dlToast.querySelector('.lec-dl-close').addEventListener('click', hideDownloadToast);
    dlToast.addEventListener('pointerenter', () => { dlHovering = true; clearTimeout(dlTimer); });
    dlToast.addEventListener('pointerleave', () => {
      dlHovering = false;
      if (!dlToast.inert && dlToast.dataset.state !== 'loading') {
        dlTimer = setTimeout(hideDownloadToast, 3200);
      }
    });
    document.body.append(dlToast);
    return dlToast;
  }

  function showDownloadToast(state, title, sub, retryUrl, autoHideMs) {
    const el = ensureDownloadToast();
    clearTimeout(dlTimer);
    el.dataset.state = state;
    const iconBox = el.querySelector('.lec-dl-icon');
    if (state === 'loading') {
      iconBox.innerHTML = '<span class="lec-dl-spinner"></span>';
    } else if (state === 'success') {
      iconBox.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg>';
    } else {
      iconBox.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 8v5m0 3.2h.01"/></svg>';
    }
    el.querySelector('.lec-dl-title').textContent = title;
    el.querySelector('.lec-dl-sub').textContent = sub;
    const retryBtn = el.querySelector('.lec-dl-retry');
    if (retryUrl) {
      retryBtn.href = retryUrl;
      retryBtn.hidden = false;
    } else {
      retryBtn.hidden = true;
    }
    el.inert = false;
    el.classList.add('is-open');
    if (autoHideMs && !dlHovering) {
      dlTimer = setTimeout(hideDownloadToast, autoHideMs);
    }
  }

  function triggerBrowserDownload(href, downloadAttr) {
    const link = document.createElement('a');
    link.href = href;
    if (downloadAttr !== null && downloadAttr !== undefined) link.setAttribute('download', downloadAttr);
    else link.setAttribute('download', '');
    link.rel = 'noopener noreferrer';
    link.style.display = 'none';
    document.body.append(link);
    link.click();
    link.remove();
  }

  document.addEventListener('click', async e => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('.content a[href]');
    if (!a || a.closest('.lec-dl-toast') || !isDownloadLink(a)) return;

    e.preventDefault();
    const href = a.href;
    const downloadAttr = a.getAttribute('download');
    const fileName = extractFileName(href, a.textContent.trim());
    const seq = ++dlSeq;

    if (navigator.onLine === false) {
      showDownloadToast('error', `下载失败：${fileName}`, '当前处于离线状态，请检查网络连接后重试。', href, 8000);
      return;
    }

    showDownloadToast('loading', `正在准备下载 ${fileName}`, '正在连接下载源，请稍候…', null, 0);

    let sameOrigin = false;
    try { sameOrigin = new URL(href, location.origin).origin === location.origin; } catch {}

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 8000);

    try {
      if (sameOrigin) {
        const res = await fetch(href, { method: 'HEAD', cache: 'no-cache', signal: controller.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
      } else {
        await fetch(href, { mode: 'no-cors', cache: 'no-cache', signal: controller.signal });
      }
      clearTimeout(timeoutId);
      if (seq !== dlSeq) return;
      triggerBrowserDownload(href, downloadAttr);
      showDownloadToast('success', `正在下载 ${fileName}`, '已唤起浏览器下载，如未开始可点击右侧重试。', href, 6000);
    } catch (err) {
      clearTimeout(timeoutId);
      if (seq !== dlSeq) return;
      const isTimeout = err?.name === 'AbortError';
      const reason = isTimeout
        ? '连接下载源超时，请检查网络或代理后重试。'
        : (err?.message?.startsWith('HTTP ')
          ? `文件不可用（${err.message}），可尝试手动打开链接。`
          : '无法连接到下载源，请检查网络环境后重试。');
      showDownloadToast('error', `下载失败：${fileName}`, reason, href, 9000);
    }
  });
})();
