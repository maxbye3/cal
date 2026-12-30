(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const picker = $('mood-date'), faces = $('mood-faces'), moodStatus = $('mood-status');
  const number = new Intl.NumberFormat();
  const charts = [
    { key: 'sleep', unit: 'Hours', minimum: 12, increment: 3, scale: 60, format: value => `${Math.floor(value / 60)} h ${value % 60} min` },
    { key: 'latency', unit: 'Minutes', minimum: 20, increment: 5, scale: 1, format: value => `${number.format(value)} min` },
    { key: 'steps', unit: 'Steps', minimum: 4000, increment: 1000, scale: 1, format: value => `${number.format(value)} steps` },
  ].map(chart => ({
    ...chart, card: $(chart.key + '-chart'), viewport: $(chart.key + '-plot-area'),
    plot: $(chart.key + '-plot'), reading: $(chart.key + '-reading'), status: $(chart.key + '-status'),
  }));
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
  let dates = [], session, rows = [], pending = false, displayedMoods;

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

  function drawAll() {
    charts.forEach(draw);
  }

  function draw({ key, unit, minimum, increment, scale, format, card, viewport, plot, reading }) {
    const points = rows.map(row => ({ date: row.date, value: row[key] }));
    if (card.hidden || !rows.length) return;
    const left = 42, top = 22, bottom = 151;
    const width = viewport.clientWidth;
    if (width < 100) return;
    const span = width - left - 18;
    const spacing = span / (rows.length - 1);
    const x = i => left + i * spacing;
    const peak = Math.max(minimum, ...points.map(point => (point.value ?? 0) / scale));
    const magnitude = 10 ** Math.floor(Math.log10(peak / 4));
    const step = peak > minimum * 2 ? Math.ceil(peak / 4 / magnitude) * magnitude : increment;
    const limit = Math.ceil(peak / step) * step;
    const y = minutes => bottom - minutes / (scale * limit) * (bottom - top);
    const tickCount = Math.min(rows.length, 7, Math.max(2, Math.floor(span / 68) + 1));
    plot.setAttribute('viewBox', `0 0 ${width} 183`);
    plot.classList.toggle('sleep-dense', spacing < 24);
    plot.replaceChildren();
    reading.textContent = '';

    svg(plot, 'text', { x: 4, y: 12 }, unit);
    for (let hours = 0; hours <= limit; hours += step) {
      const height = y(hours * scale);
      svg(plot, 'line', { x1: left, x2: width - 18, y1: height, y2: height, class: 'sleep-gridline' });
      svg(plot, 'text', { x: left - 8, y: height + 4, 'text-anchor': 'end' }, key === 'steps' && hours >= 1000 ? `${hours / 1000}k` : hours);
    }
    svg(plot, 'line', { x1: left, x2: left, y1: top, y2: bottom, class: 'sleep-gridline' });

    let path = '';
    points.forEach(({ value: minutes }, index) => {
      if (minutes === null) return;
      path += `${index && points[index - 1].value !== null ? 'L' : 'M'}${x(index)} ${y(minutes)} `;
    });
    svg(plot, 'path', { d: path, class: 'sleep-line' });

    for (let i = 0; i < tickCount; i++) {
      const index = Math.round(i * (rows.length - 1) / (tickCount - 1));
      const anchor = i === 0 ? 'start' : i === tickCount - 1 ? 'end' : 'middle';
      svg(plot, 'text', { x: x(index), y: 173, 'text-anchor': anchor }, shortDate.format(atNoon(rows[index].date)));
    }
    points.forEach(({ date, value: minutes }, index) => {
      const position = x(index);
      if (minutes === null) return;
      const mood = key === 'sleep' ? moods[displayedMoods?.[date] - 1] : null;
      const height = y(minutes);
      const duration = format(minutes);
      const label = [fullDate.format(atNoon(date)), duration, mood?.label].filter(Boolean).join(' · ');
      const point = svg(plot, 'g', { tabindex: 0, role: 'img', 'aria-label': label, class: 'sleep-point' });
      svg(point, 'title', {}, label);
      const hitWidth = Math.min(spacing, 22);
      svg(point, 'rect', { x: position - hitWidth / 2, y: height - 11, width: hitWidth, height: 22, fill: 'transparent' });
      svg(point, 'circle', { cx: position, cy: height, r: spacing < 8 ? 2 : 3.5, class: 'sleep-dot', 'data-mood': Boolean(mood) });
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

  function refreshPlot() {
    const results = session.results;
    const loading = dates.some(date => !results.has(date));
    rows = dates.map(date => ({
      date, sleep: null, latency: null, steps: null, ...results.get(date)?.value,
    }));
    const failed = dates.some(date => results.get(date)?.status === 'rejected');
    for (const { key, status, plot } of charts) {
      status.textContent = loading ? 'Loading health data…'
        : failed ? 'Could not load all health data.'
        : rows.every(row => row[key] === null) ? 'No readings for this period.' : '';
      plot.setAttribute('aria-busy', String(loading));
    }
    drawAll();
  }

  async function load(active) {
    if (active.loading) return;
    active.loading = true;
    try {
      while (session === active) {
        const pending = dates.filter(date => !active.results.has(date)).slice(-12);
        if (!pending.length) break;
        const results = await Promise.allSettled(pending.map(date => active.read(date)));
        pending.forEach((date, i) => active.results.set(date, results[i]));
      }
    } finally {
      active.loading = false;
      if (session === active) refreshPlot();
    }
  }

  window.CalendarMood = {
    stamp(date) {
      const mood = moods[window.CalendarCloud?.moods()[date] - 1];
      return mood && { key: 'mood', symbol: mood.symbol, label: 'Mood · ' + mood.label };
    },
    updateToday(today) {
      if (!picker.value || picker.value === picker.max) picker.value = today;
      picker.max = today;
      updateButtons();
    },
    updateRange({ end, length }) {
      if (!session || (dates.at(-1) === end && dates.length === length)) return;
      dates = Array.from({ length }, (_, index) => window.CalendarInsightsModel.shift(end, index + 1 - length));
      for (const [date, result] of session.results) {
        if (result.status === 'rejected') session.results.delete(date);
      }
      refreshPlot();
      void load(session);
    },
    connectSleep(read) {
      session = read ? { read, results: new Map() } : null;
      dates = [];
      rows = [];
      for (const { card, plot, reading, status } of charts) {
        card.hidden = !read;
        plot.replaceChildren();
        reading.textContent = status.textContent = '';
        plot.removeAttribute('aria-busy');
      }
      if (session) this.updateRange(window.CalendarInsights.getRange());
    },
  };

  window.addEventListener('calendar:cloud', () => {
    updateButtons();
    const records = window.CalendarCloud?.moods();
    if (records === displayedMoods) return;
    displayedMoods = records;
    draw(charts[0]);
  });
  const observer = new ResizeObserver(entries => {
    for (const { target } of entries) draw(charts.find(chart => chart.viewport === target));
  });
  charts.forEach(({ viewport }) => observer.observe(viewport));
})();
