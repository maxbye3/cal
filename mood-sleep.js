(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const picker = $('mood-date'), faces = $('mood-faces'), moodStatus = $('mood-status');
  const card = $('sleep-chart'), viewport = $('sleep-scroll'), plot = $('sleep-plot');
  const sleepStatus = $('sleep-status'), reading = $('sleep-reading');
  const moods = [
    { symbol: '😫', label: 'Awful' },
    { symbol: '😣', label: 'Low' },
    { symbol: '🫤', label: 'Neutral' },
    { symbol: '🙂', label: 'Good' },
    { symbol: '😁', label: 'Great' },
  ];
  const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  const fullDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
  const atNoon = date => new Date(date + 'T12:00:00');
  let dates = [], session, rows = [], pending = false, displayedMoods, width = 0;

  const buttons = moods.map(({ symbol, label }, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.disabled = true;
    button.textContent = symbol;
    button.title = label;
    button.setAttribute('aria-label', label);
    button.addEventListener('click', async () => {
      if (button.disabled || pending) return;
      const date = picker.value;
      pending = true;
      moodStatus.textContent = '';
      updateButtons();
      let saved = false;
      try {
        saved = await window.CalendarCloud.saveMood(date, index + 1);
      } catch {
        saved = false;
      } finally {
        pending = false;
        moodStatus.textContent = saved ? 'Mood saved.' : 'Could not save mood.';
        updateButtons();
      }
    });
    faces.append(button);
    return button;
  });

  function updateButtons() {
    const cloud = window.CalendarCloud;
    const selected = cloud?.moods()[picker.value];
    const disabled = pending || !cloud?.diaryReady || !cloud.canStamp || !picker.value || picker.value > picker.max;
    buttons.forEach((button, index) => {
      button.disabled = disabled;
      button.setAttribute('aria-pressed', String(selected === index + 1));
    });
  }

  picker.addEventListener('change', () => {
    moodStatus.textContent = '';
    updateButtons();
    if (picker.value && picker.value <= picker.max) window.CalendarHistory.showDate(picker.value);
  });

  function svg(parent, tag, attributes, value) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, data] of Object.entries(attributes)) node.setAttribute(name, data);
    if (value !== undefined) node.textContent = value;
    parent.append(node);
    return node;
  }

  function draw() {
    if (card.hidden || !rows.length) return;
    const left = 42, top = 22, bottom = 151;
    const width = Math.max(viewport.clientWidth, left + rows.length * 26 + 28);
    const span = width - left - 18;
    const x = i => left + (i + 0.5) * span / rows.length;
    const limit = Math.max(12, Math.ceil(Math.max(...rows.map(row => row.minutes ?? 0)) / 180) * 3);
    const y = minutes => bottom - minutes / (60 * limit) * (bottom - top);
    const tickStep = Math.ceil(rows.length / Math.max(2, Math.floor(width / 105)));
    plot.setAttribute('viewBox', `0 0 ${width} 183`);
    plot.style.width = width + 'px';
    plot.replaceChildren();
    reading.textContent = '';

    svg(plot, 'text', { x: 4, y: 12 }, 'Hours');
    for (let hours = 0; hours <= limit; hours += 3) {
      const height = y(hours * 60);
      svg(plot, 'line', { x1: left, x2: width - 18, y1: height, y2: height, class: 'sleep-gridline' });
      svg(plot, 'text', { x: left - 8, y: height + 4, 'text-anchor': 'end' }, hours);
    }
    svg(plot, 'line', { x1: left, x2: left, y1: top, y2: bottom, class: 'sleep-gridline' });

    let path = '';
    rows.forEach(({ minutes }, index) => {
      if (minutes === null) return;
      path += `${index && rows[index - 1].minutes !== null ? 'L' : 'M'}${x(index)} ${y(minutes)} `;
    });
    svg(plot, 'path', { d: path, class: 'sleep-line' });

    rows.forEach(({ date, minutes }, index) => {
      const position = x(index);
      if (index % tickStep === 0) {
        svg(plot, 'text', { x: position, y: 173, 'text-anchor': 'middle' }, shortDate.format(atNoon(date)));
      }
      if (minutes === null) return;
      const mood = moods[displayedMoods?.[date] - 1];
      const height = y(minutes);
      const duration = `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
      const label = [fullDate.format(atNoon(date)), duration, mood?.label].filter(Boolean).join(' · ');
      const point = svg(plot, 'g', { tabindex: 0, role: 'img', 'aria-label': label, class: 'sleep-point' });
      svg(point, 'title', {}, label);
      svg(point, 'circle', { cx: position, cy: height, r: 11, fill: 'transparent' });
      svg(point, 'circle', { cx: position, cy: height, r: 3.5, class: 'sleep-dot' });
      if (mood) {
        svg(point, 'text', {
          x: position, y: height < 39 ? height + 21 : height - 8, 'text-anchor': 'middle', class: 'sleep-emoji',
        }, mood.symbol);
      }
      const show = () => { reading.textContent = label; };
      point.addEventListener('focus', show);
      point.addEventListener('pointerenter', show);
      point.addEventListener('click', show);
    });
  }

  async function load() {
    if (!session || !dates.length) return;
    const active = session, range = dates;
    const past = range.filter(date => date <= picker.max);
    card.hidden = false;
    plot.replaceChildren();
    reading.textContent = '';
    rows = [];
    sleepStatus.textContent = 'Loading sleep data…';
    plot.setAttribute('aria-busy', 'true');

    const results = await Promise.allSettled(past.map(date => active.read(date)));
    if (session !== active || dates !== range) return;
    rows = range.map((date, index) => ({ date, minutes: results[index]?.value ?? null }));
    sleepStatus.textContent = results.some(result => result.status === 'rejected')
      ? 'Could not load all sleep data.'
      : rows.every(row => row.minutes === null) ? 'No sleep data for this period.' : '';
    plot.setAttribute('aria-busy', 'false');
    draw();
    const todayIndex = range.indexOf(picker.max);
    viewport.scrollLeft = todayIndex < 0 ? 0 : viewport.scrollWidth * (todayIndex + 1) / range.length - viewport.clientWidth + 24;
  }

  window.CalendarMood = {
    stamp(date) {
      const mood = moods[window.CalendarCloud?.moods()[date] - 1];
      return mood && { key: 'mood', symbol: mood.symbol, label: 'Mood · ' + mood.label };
    },
    setRange(days, today) {
      const newDay = picker.max !== today;
      if (!picker.value || picker.value === picker.max) picker.value = today;
      picker.max = today;
      updateButtons();
      if (!newDay && days[0] === dates[0] && days.length === dates.length) return;
      dates = days;
      void load();
    },
    connectSleep(read) {
      session = read ? { read } : null;
      rows = [];
      card.hidden = !read;
      plot.replaceChildren();
      reading.textContent = sleepStatus.textContent = '';
      void load();
    },
  };

  window.addEventListener('calendar:cloud', () => {
    updateButtons();
    const records = window.CalendarCloud?.moods();
    if (records === displayedMoods) return;
    displayedMoods = records;
    draw();
  });
  new ResizeObserver(() => {
    if (width === viewport.clientWidth) return;
    width = viewport.clientWidth;
    draw();
  }).observe(viewport);
})();
