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
  document.querySelectorAll('.morning-navigation nav a, .ios-mobile-tabbar a').forEach(link => {
    const linkPath = new URL(link.href, location.origin).pathname.replace(/\/+$/, '') || '/';
    if (linkPath === currentPath) {
      link.setAttribute('aria-current', 'page');
    }
  });

  // POETIZE-style Typewriter Poetry in Hero
  const tw = document.querySelector('[data-typewriter]');
  if (tw && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const lines = [
      '写下 Agent 开发、编程工具与一路学到的东西。',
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

  // Keyboard Search Shortcut (⌘K / Ctrl+K)
  const searchInput = document.querySelector('#search-input');
  if (searchInput) {
    document.addEventListener('keydown', e => {
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInput.focus();
        searchInput.select();
      } else if (e.key === 'Escape' && document.activeElement === searchInput) {
        searchInput.blur();
      }
    });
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

  // Hook code copy & link copy actions for instant Toast feedback
  document.addEventListener('click', e => {
    const codeCopy = e.target.closest('.code-header button');
    if (codeCopy) {
      window.showLecToast('代码已复制到剪贴板');
      return;
    }
    const linkCopy = e.target.closest('#copy-link');
    if (linkCopy) {
      window.showLecToast('文章链接已复制');
    }
  });

  // LEC-UI Compositor-Only Reading Progress Bar (Post pages)
  if (document.body.classList.contains('morning-post')) {
    const bar = document.createElement('div');
    bar.className = 'lec-read-progress';
    bar.setAttribute('aria-hidden', 'true');
    document.body.append(bar);
    let ticking = false;
    const updateProgress = () => {
      ticking = false;
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      const ratio = Math.min(1, Math.max(0, window.scrollY / max));
      bar.style.transform = `scaleX(${ratio.toFixed(4)})`;
    };
    window.addEventListener('scroll', () => {
      if (!ticking) {
        ticking = true;
        requestAnimationFrame(updateProgress);
      }
    }, { passive: true });
    updateProgress();
  }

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

    const sync = (instant = false) => moveTo(container.querySelector(activeSelector), instant);
    requestAnimationFrame(() => sync(true));
    window.addEventListener('resize', () => sync(true), { passive: true });

    if (hoverTrack) {
      container.addEventListener('pointerover', e => {
        const item = e.target.closest('a, button');
        if (item && container.contains(item)) moveTo(item, false);
      });
      container.addEventListener('pointerleave', () => sync(false));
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
})();
