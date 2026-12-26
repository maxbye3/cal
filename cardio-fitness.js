(() => {
  'use strict';
  const card = document.getElementById('cardio-fitness');
  const model = window.CalendarInsightsModel;
  if (!card || !model) return;

  const $ = id => document.getElementById('cardio-' + id);
  const plots = $('plots'), status = $('status');
  const plot = $('plot');
  const readMore = $('read-more'), more = $('more');
  readMore.addEventListener('click', () => {
    more.hidden = !more.hidden;
    readMore.setAttribute('aria-expanded', String(!more.hidden));
    readMore.textContent = more.hidden ? 'Read more.' : 'Read less.';
  });
  const shortDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' });
  const fullDate = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const atNoon = date => new Date(date + 'T12:00:00');
  const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
  const hasValue = value => Number.isFinite(value) && value > 0;
  const firstWearDate = '2026-12-19';
  const left = 42, right = 42, top = 9, bottom = 118;
  let session, rows = [], selected = -1, width = 0, guide, markers = [], pinned = false;

  function svg(parent, tag, attrs, value) {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, data] of Object.entries(attrs)) node.setAttribute(name, data);
    if (value !== undefined) node.textContent = value;
    parent.append(node);
    return node;
  }

  function domain(...keys) {
    const values = rows.flatMap(row => keys.map(key => row[key])).filter(hasValue);
    if (!values.length) return null;
    const min = Math.min(...values), max = Math.max(...values);
    const rough = Math.max(1, (max - min) / 3);
    const magnitude = 10 ** Math.floor(Math.log10(rough));
    const step = [1, 2, 5, 10].find(factor => factor * magnitude >= rough) * magnitude;
    const start = Math.max(0, Math.floor((min - step / 2) / step) * step);
    const end = Math.ceil((max + step / 2) / step) * step;
    const ticks = Array.from({ length: Math.round((end - start) / step) + 1 }, (_, i) => start + i * step);
    return { ticks, y: value => bottom - (value - start) / (end - start) * (bottom - top) };
  }

  const x = index => left + (rows.length === 1 ? 0.5 : index / (rows.length - 1)) * (width - left - right);

  function drawAxis(scale, key, grid) {
    const isLeft = key === 'average';
    const edge = isLeft ? left : width - right;
    svg(plot, 'line', { x1: edge, x2: edge, y1: top, y2: bottom, class: 'cardio-gridline' });
    for (const tick of scale.ticks) {
      const y = scale.y(tick);
      if (grid) svg(plot, 'line', { x1: left, x2: width - right, y1: y, y2: y, class: 'cardio-gridline' });
      svg(plot, 'text', {
        x: edge + (isLeft ? -7 : 7), y, 'text-anchor': isLeft ? 'end' : 'start',
        'dominant-baseline': 'middle', class: `cardio-axis-${key}`,
      }, number.format(tick));
    }
  }

  function drawAverage(scale, key, style) {
    let path = '', connected = false;
    rows.forEach((row, i) => {
      if (row[key] === null) {
        connected = false;
        return;
      }
      const y = scale.y(row[key]);
      path += `${connected ? 'L' : 'M'}${x(i)} ${y}`;
      if (!connected && rows[i + 1]?.[key] == null) {
        svg(plot, 'circle', { cx: x(i), cy: y, r: 2, class: `${style}-point` });
      }
      connected = true;
    });
    svg(plot, 'path', { d: path, class: style });
  }

  function highlight(index) {
    selected = index;
    const row = rows[index], reading = $('reading');
    const coordinate = x(index);
    if (guide) {
      guide.style.display = row ? '' : 'none';
      guide.setAttribute('x1', coordinate);
      guide.setAttribute('x2', coordinate);
    }
    for (const { marker, scale, key } of markers) {
      const value = row?.[key];
      marker.style.display = hasValue(value) ? '' : 'none';
      if (hasValue(value)) {
        marker.setAttribute('cx', coordinate);
        marker.setAttribute('cy', scale.y(value));
      }
    }
    if (!row) {
      reading.replaceChildren();
      return;
    }
    const values = [];
    if (row.resting !== null) values.push(`${number.format(row.resting)} bpm daily`);
    if (row.average !== null) values.push(`${number.format(row.average)} bpm 7-day avg`);
    if (row.hrv !== null) values.push(`${number.format(row.hrv)} ms nightly HRV`);
    if (row.hrvAverage !== null) values.push(`${number.format(row.hrvAverage)} ms 7-day HRV avg (${row.hrvNights} nights)`);
    const date = document.createElement('time');
    date.dateTime = row.date;
    date.textContent = fullDate.format(atNoon(row.date));
    reading.replaceChildren(date, ' · ', values.join(' · ') || 'No readings');
  }

  function draw() {
    if (!rows.length || plots.hidden) return;
    width = Math.round(plots.clientWidth);
    if (width <= left + right) return;
    plot.setAttribute('viewBox', `0 0 ${width} 145`);
    plot.replaceChildren();
    const average = domain('average'), hrv = domain('hrv', 'hrvAverage');
    if (average) drawAxis(average, 'average', true);
    if (hrv) drawAxis(hrv, 'hrv', !average);
    svg(plot, 'line', { x1: left, x2: width - right, y1: bottom, y2: bottom, class: 'cardio-gridline' });
    if (average) drawAverage(average, 'average', 'cardio-average');
    if (hrv) {
      drawAverage(hrv, 'hrvAverage', 'cardio-hrv-average');
      rows.forEach((row, i) => {
        if (row.hrv !== null) svg(plot, 'circle', { cx: x(i), cy: hrv.y(row.hrv), r: 4, class: 'cardio-hrv-point' });
      });
    }
    const ticks = Math.min(rows.length, 7, Math.max(2, Math.floor((width - left - right) / 68) + 1));
    for (let i = 0; i < ticks; i++) {
      const index = ticks === 1 ? 0 : Math.round(i * (rows.length - 1) / (ticks - 1));
      svg(plot, 'text', { x: x(index), y: 137, 'text-anchor': 'middle' }, shortDate.format(atNoon(rows[index].date)));
    }
    guide = svg(plot, 'line', { y1: top, y2: bottom, class: 'cardio-guide' });
    markers = Object.entries({ average, hrv }).filter(([, scale]) => scale).map(([key, scale]) => ({
      key, scale, marker: svg(plot, 'circle', { r: 4, class: `cardio-marker cardio-marker-${key}` }),
    }));
    highlight(selected);
  }

  function pointAt(event) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rows.length || !rect.width) return -1;
    const position = (event.clientX - rect.left) * width / rect.width;
    const index = Math.round((position - left) / (width - left - right) * (rows.length - 1));
    return Math.min(rows.length - 1, Math.max(0, index));
  }

  plot.addEventListener('pointermove', event => {
    if (event.pointerType !== 'touch' && !pinned) {
      const index = pointAt(event);
      if (index !== selected) highlight(index);
    }
  });
  plot.addEventListener('pointerleave', () => { if (!pinned) highlight(-1); });
  plot.addEventListener('click', event => {
    const index = pointAt(event);
    pinned = !pinned || index !== selected;
    highlight(pinned ? index : -1);
  });
  plots.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      pinned = false;
      highlight(-1);
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      const index = selected < 0 ? rows.length - 1 : selected + (event.key === 'ArrowLeft' ? -1 : 1);
      highlight(Math.min(rows.length - 1, Math.max(0, index)));
    }
  });
  new ResizeObserver(() => { if (Math.round(plots.clientWidth) !== width) draw(); }).observe(plots);

  function refresh(state) {
    const missing = state.dates.some(date => !state.readings.has(date));
    const selectedDate = rows[selected]?.date;
    status.textContent = state.error ? 'Could not load Fitbit data.' : missing ? 'Loading Fitbit data…' : '';
    status.hidden = !status.textContent;
    plots.setAttribute('aria-busy', String(missing && !state.error));

    rows = model.cardioDays(state.readings, state.end, state.length);
    selected = rows.findIndex(row => row.date === selectedDate);
    if (selected < 0) pinned = false;
    const resting = rows.findLast(row => row.resting !== null);
    const hrv = rows.findLast(row => row.hrv !== null);
    $('resting-latest').textContent = resting
      ? `Latest daily reading · ${number.format(resting.resting)} bpm`
      : !missing ? 'No resting heart rate readings in this range' : '';
    $('hrv-latest').textContent = hrv
      ? `Latest nightly median · ${number.format(hrv.hrv)} ms · ${fullDate.format(atNoon(hrv.date))}`
      : !missing ? 'No HRV readings in this range' : '';
    draw();
  }

  async function load(state) {
    if (state.loading) return;
    state.loading = true;
    try {
      while (state === session) {
        const pending = state.dates.filter(date => !state.readings.has(date)).slice(0, 12);
        if (!pending.length) break;
        const values = await Promise.all(pending.map(state.read));
        if (state !== session) return;
        pending.forEach((date, i) => state.readings.set(date, values[i]));
      }
    } catch {
      if (state === session) state.error = true;
    } finally {
      state.loading = false;
      if (state === session) refresh(state);
    }
  }

  function updateRange({ end, length }) {
    const state = session;
    if (!state || (state.end === end && state.length === length && !state.error)) return;
    state.end = end;
    state.length = length;
    state.dates = Array.from({ length: length + 6 }, (_, offset) => model.shift(end, -offset))
      .filter(date => date >= firstWearDate);
    state.error = false;
    card.hidden = plots.hidden = end < firstWearDate;
    if (card.hidden) return;
    refresh(state);
    if (state.dates.some(date => !state.readings.has(date))) void load(state);
  }

  window.CalendarCardio = {
    updateRange,
    connect(read) {
      session = null;
      highlight(-1);
      rows = [];
      guide = undefined;
      markers = [];
      pinned = false;
      plots.hidden = true;
      card.hidden = !read;
      status.hidden = true;
      status.textContent = '';
      $('resting-latest').textContent = '';
      $('hrv-latest').textContent = '';
      plot.replaceChildren();
      if (!read) return;
      session = { read, readings: new Map() };
      updateRange(window.CalendarInsights.getRange());
    },
  };
})();
