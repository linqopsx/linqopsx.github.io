(() => {
  const main = document.querySelector('.morning-explore main');
  const find = selector => main.querySelector(selector);
  const view = find('[data-view]').dataset.view;
  window.initLecSlider?.(find('.explore-nav'), '.is-active', true);

  const input = find('.explore-search input');
  const clear = find('[data-clear]');
  const dropdown = find('[data-cat-dropdown]');
  const dropdownTrigger = dropdown?.querySelector('.explore-dropdown-trigger');
  const dropdownMenu = dropdown?.querySelector('.explore-dropdown-menu');
  const dropdownLabel = dropdown?.querySelector('[data-cat-label]');
  const dropdownOptions = dropdown ? Array.from(dropdown.querySelectorAll('[data-cat-option]')) : [];
  let selectedCategory = '';
  const archive = find('[data-archive]');
  const choices = main.querySelectorAll('[data-year], [data-tag]');
  const groups = main.querySelectorAll('[data-group]');
  const items = Array.from(main.querySelectorAll('[data-item]'), node => ({
    node,
    text: node.dataset.search.toLowerCase(),
    year: node.closest('[data-group]')?.dataset.group,
    categories: JSON.parse(node.dataset.categories || '[]'),
    tags: JSON.parse(node.dataset.tags || '[]')
  }));
  let selected = choices[0];

  function closeDropdown(restoreFocus = false) {
    if (!dropdown || dropdownMenu.hidden) return;
    dropdownMenu.hidden = true;
    dropdownTrigger.setAttribute('aria-expanded', 'false');
    if (restoreFocus) dropdownTrigger.focus();
  }

  function setCategory(value) {
    selectedCategory = value;
    if (dropdownLabel) dropdownLabel.textContent = value || '全部分类';
    dropdownTrigger?.classList.toggle('is-filtered', Boolean(value));
    dropdownOptions.forEach(opt => {
      opt.setAttribute('aria-selected', String(opt.dataset.catOption === value));
    });
  }

  function update() {
    const query = input.value.trim().toLowerCase();
    const { year, tag } = selected?.dataset || {};
    clear.hidden = !input.value;
    choices.forEach(button => button.setAttribute('aria-pressed', button === selected));
    let count = 0;
    for (const item of items) {
      item.node.hidden = !item.text.includes(query)
        || !!(year && item.year !== year)
        || !!(selectedCategory && !item.categories.includes(selectedCategory))
        || !!(tag && !item.tags.includes(tag));
      if (!item.node.hidden) count++;
    }
    for (const group of groups) {
      const size = group.querySelectorAll('[data-item]:not([hidden])').length;
      group.hidden = !size;
      group.querySelector('.explore-badge').textContent = size + ' 篇';
    }
    if (archive) {
      archive.hidden = !tag;
      if (tag && selected?.dataset.archiveUrl) archive.href = selected.dataset.archiveUrl;
      find('.explore-results button').hidden = !tag && !query;
    }
    const prefix = archive ? (tag || '全部标签') + ' · ' : '';
    find('output').textContent = prefix + count + (view === 'categories' ? ' 个专栏' : ' 篇文章');
    find('.explore-empty').hidden = count > 0;
  }

  input.addEventListener('input', update);
  if (dropdown) {
    dropdownTrigger.addEventListener('click', () => {
      const open = dropdownMenu.hidden;
      dropdownMenu.hidden = !open;
      dropdownTrigger.setAttribute('aria-expanded', String(open));
      if (open) {
        const active = dropdownOptions.find(opt => opt.getAttribute('aria-selected') === 'true') || dropdownOptions[0];
        active?.focus();
      }
    });
    dropdownOptions.forEach((opt, idx) => {
      opt.addEventListener('click', () => {
        setCategory(opt.dataset.catOption || '');
        closeDropdown(true);
        update();
      });
      opt.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); closeDropdown(true); }
        else if (e.key === 'ArrowDown') { e.preventDefault(); dropdownOptions[(idx + 1) % dropdownOptions.length]?.focus(); }
        else if (e.key === 'ArrowUp') { e.preventDefault(); dropdownOptions[(idx - 1 + dropdownOptions.length) % dropdownOptions.length]?.focus(); }
      });
    });
    document.addEventListener('click', e => {
      if (!dropdown.contains(e.target)) closeDropdown(false);
    });
    document.addEventListener('keydown', e => {
      if (e.key === 'Escape' && !dropdownMenu.hidden) closeDropdown(true);
    });
  }
  choices.forEach(button => button.addEventListener('click', () => {
    selected = button === selected ? choices[0] : button;
    update();
    if (archive && matchMedia('(prefers-reduced-motion: no-preference)').matches) {
      find('.explore-list').animate([{ opacity: 0.6 }, { opacity: 1 }], 180);
    }
  }));
  main.querySelectorAll('[data-clear], [data-reset]').forEach(button => {
    button.addEventListener('click', () => {
      if (button !== clear) {
        selected = choices[0];
        setCategory('');
      }
      input.value = '';
      input.focus();
      update();
    });
  });
  update();
})();
