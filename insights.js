(() => {
  'use strict';
  const root = document.getElementById('calendar-insights'), model = window.CalendarInsightsModel;
  const $ = id => document.getElementById('insights-' + id);
  const dayCard = $('day-card'), dayDate = $('day-date');
  if (!root || !model || !dayCard || !dayDate) return;
  const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const pretty = key => new Date(key + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const fullDate = key => new Date(key + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  const number = n => new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 }).format(n);
  const delta = n => `${n > 0 ? '+' : ''}${Math.round(n)} pp`;
  const countText = n => n === null ? '—' : `${n}/${period()}`;
  const period = () => Number($('period').value);
  const through = () => $('through').value;
  let data = null, selected = 'quietMoment', heatCell = null;
  const today = () => model.dateKey(new Date());
  const yesterday = () => model.shift(today(), -1);
  let followToday = true;
  $('through').value = yesterday(); $('through').max = yesterday();
  dayDate.value = dayDate.max = today();
  for (const select of root.querySelectorAll('.insights-activities')) {
    for (const a of model.activities) { const option = document.createElement('option'); option.value = a.key; option.textContent = a.label; select.appendChild(option); }
  }
  $('time-kind').value = 'todo';
  $('trend-kind').value = 'todo';
  $('weekday-activity').value = 'todo';
  $('weekday-activity').querySelector('option[value="todo"]').textContent = 'Todos';
  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text !== undefined) node.textContent = text;
    if (className) node.className = className;
    return node;
  }
  const ns = 'http://www.w3.org/2000/svg';
  function svgNode(svg, name, attrs, text) {
    const node = document.createElementNS(ns, name);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    if (text !== undefined) node.textContent = text;
    svg.appendChild(node); return node;
  }
  function renderSpider() {
    const values = model.compare(data, through(), period()), svg = $('spider'), mobile = window.innerWidth <= 600;
    svg.replaceChildren(); svg.setAttribute('viewBox', mobile ? '0 0 440 440' : '0 0 900 800');
    const cx = mobile ? 220 : 450, cy = mobile ? 220 : 400, radius = mobile ? 150 : 250, labelRadius = mobile ? 186 : 300;
    const point = (i, r) => { const angle = -Math.PI / 2 + i * 2 * Math.PI / values.length; return [cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]; };
    for (let k = 1; k <= 4; k++) {
      svgNode(svg, 'polygon', { points: values.map((_, i) => point(i, radius * k / 4).join(',')).join(' '), fill: 'none', stroke: '#d9e5e6' });
      svgNode(svg, 'text', { x: cx + 5, y: cy - radius * k / 4 - 5, 'font-size': mobile ? 12 : 15, fill: '#667986' }, k * 25 + '%');
    }
    values.forEach((a, i) => {
      const p = point(i, radius), q = point(i, labelRadius);
      svgNode(svg, 'line', { x1: cx, y1: cy, x2: p[0], y2: p[1], stroke: '#e0e7eb' });
      const control = svgNode(svg, 'g', { role: 'button', tabindex: 0, 'data-activity': a.key,
        'aria-label': a.label + ': ' + (a.now === null ? 'No recorded history' : countText(a.now) + ' recent, ' + countText(a.old) + ' previous'),
        'aria-pressed': String(a.key === selected), class: 'insights-spoke' });
      svgNode(control, 'title', {}, a.label);
      svgNode(control, 'circle', { cx: q[0], cy: q[1], r: 21, fill: a.key === selected ? '#cdebe2' : '#f0f7f5', stroke: a.key === selected ? '#117f6c' : 'none', 'stroke-width': 2 });
      if (a.icon) svgNode(control, 'image', { href: 'assets/' + a.icon + '.svg', x: q[0] - 14, y: q[1] - 14, width: 28, height: 28, 'aria-hidden': 'true' });
      else svgNode(control, 'text', { x: q[0], y: q[1] + 7, 'text-anchor': 'middle', 'font-size': 23, fill: '#34495e', 'aria-hidden': 'true' }, a.symbol);
      const select = () => { selected = a.key; renderSpider(); svg.querySelector(`[data-activity="${a.key}"]`).focus({ preventScroll: true }); };
      control.addEventListener('click', select);
      control.addEventListener('keydown', event => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); select(); } });
    });
    for (const [field, color, dash] of [['old', '#b84c40', '6 5'], ['now', '#117f6c', '']]) {
      const complete = values.every(a => a[field] !== null);
      if (complete) svgNode(svg, 'polygon', { points: values.map((a, i) => point(i, radius * a[field] / period()).join(',')).join(' '), fill: color + '15', stroke: color, 'stroke-width': 2.5, 'stroke-dasharray': dash });
      else {
        let path = '';
        values.forEach((a, i) => {
          const next = values[(i + 1) % values.length];
          if (a[field] === null || next[field] === null) return;
          path += `M${point(i, radius * a[field] / period()).join(',')}L${point((i + 1) % values.length, radius * next[field] / period()).join(',')}`;
        });
        svgNode(svg, 'path', { d: path, fill: 'none', stroke: color, 'stroke-width': 2.5, 'stroke-dasharray': dash });
      }
    }
    for (const a of values) if (a.now !== null) {
      const p = point(a.index, radius * a.now / period());
      const dot = svgNode(svg, 'circle', { cx: p[0], cy: p[1], r: a.key === selected ? 6 : 3, fill: '#117f6c' });
      svgNode(dot, 'title', {}, a.label + ': ' + countText(a.now) + ' days logged');
    }
    const a = values.find(a => a.key === selected);
    $('spider-detail').textContent = a.now === null ? `${a.label} · ${a.key === 'todo' && !data.todosLoaded ? 'Task data unavailable' : 'No recorded history'}` : `${a.label} · ${countText(a.now)} recent · ${countText(a.old)} previous · ${delta(a.change)}`;
  }
  function renderWeekdays() {
    const key = $('weekday-activity').value, bars = $('weekdays'); bars.replaceChildren();
    if (key === 'todo') {
      const legend = element('div', undefined, 'insights-legend insights-todo-legend');
      for (const [series, name] of [['created', 'Added'], ['completed', 'Completed']]) {
        const item = element('span', undefined, series); item.append(element('i'), element('span', name)); legend.appendChild(item);
      }
      bars.appendChild(legend);
      const values = model.todoWeekdays(data, through(), period());
      const max = Math.max(1, ...values.flatMap(a => [a.created || 0, a.completed || 0]));
      values.forEach((value, i) => {
        const row = element('div', undefined, 'insights-bar insights-todo-bar');
        const tracks = element('div', undefined, 'insights-todo-tracks'), counts = element('div', undefined, 'insights-todo-counts');
        row.appendChild(element('span', names[i]));
        for (const [series, name] of [['created', 'added'], ['completed', 'completed']]) {
          const track = element('div', undefined, 'insights-bar-track ' + series), fill = element('span');
          fill.style.width = ((value[series] || 0) / max * 100) + '%'; track.appendChild(fill); tracks.appendChild(track);
          counts.appendChild(element('span', value[series] === null ? '—' : String(value[series]), series));
          track.setAttribute('role', 'img'); track.setAttribute('aria-label', `${names[i]} · ${value[series] === null ? 'unavailable' : value[series]} tasks ${name}`);
        }
        row.append(tracks, counts); bars.appendChild(row);
      });
      return;
    }
    model.weekdays(data, key, through(), period()).forEach((a, i) => {
      const row = element('div', undefined, 'insights-bar'), track = element('div', undefined, 'insights-bar-track'), fill = element('span');
      fill.style.width = (a.logged === null || !a.total ? 0 : a.logged / a.total * 100) + '%'; track.appendChild(fill);
      row.append(element('span', names[i]), track, element('span', a.logged === null ? '—' : `${a.logged}/${a.total} days`)); bars.appendChild(row);
    });
  }
  function renderTimes() {
    const kind = $('time-kind').value, isTodo = kind === 'todo';
    const cells = isTodo ? model.todoTimes(data, through(), period()) : model.times(data, kind, through(), period());
    const counts = isTodo ? cells.flat().flatMap(cell => [cell.created, cell.completed]) : cells.flat();
    const max = Math.max(1, ...counts), total = counts.reduce((a, b) => a + b, 0);
    $('time-todo-legend').hidden = !isTodo;
    const heat = $('times'); heat.replaceChildren(element('span'));
    ['00–06', '06–12', '12–18', '18–24'].forEach((text, i) => { const title = element('div', ['Night', 'Morning', 'Afternoon', 'Evening'][i], 'insights-hour'); title.appendChild(element('span', text)); heat.appendChild(title); });
    const detail = (i, j, count) => `${names[i]} · ${String(j * 6).padStart(2, '0')}:00–${String((j + 1) * 6).padStart(2, '0')}:00 · ${isTodo ? `${count.created} added · ${count.completed} completed` : `${count} completions`}`;
    names.forEach((name, i) => {
      heat.appendChild(element('span', name));
      cells[i].forEach((count, j) => {
        const button = element('button', isTodo ? undefined : count); button.type = 'button';
        if (isTodo) {
          button.className = 'insights-todo-time';
          for (const [series, rgb] of [['created', '88,119,184'], ['completed', '17,127,108']]) {
            const value = element('span', data.todosLoaded ? String(count[series]) : '—', series);
            value.style.background = count[series] ? `rgba(${rgb},${.12 + .6 * count[series] / max})` : '#f4f7f8';
            if (count[series] / max > .65) value.style.color = 'white';
            button.appendChild(value);
          }
        } else {
          button.style.background = count ? `rgba(17,127,108,${.12 + .6 * count / max})` : '#f4f7f8';
          if (count / max > .65) button.style.color = 'white';
        }
        button.setAttribute('aria-label', isTodo && !data.todosLoaded ? `${name} · Task data unavailable` : detail(i, j, count)); button.setAttribute('aria-pressed', String(heatCell === i + '-' + j));
        button.addEventListener('click', () => { heatCell = i + '-' + j; renderTimes(); }); heat.appendChild(button);
      });
    });
    const selected = heatCell?.split('-').map(Number);
    $('time-detail').textContent = isTodo && !data.todosLoaded ? 'Task data unavailable' : selected && cells[selected[0]]?.[selected[1]] !== undefined ? detail(selected[0], selected[1], cells[selected[0]][selected[1]]) : isTodo ? `${cells.flat().reduce((sum, cell) => sum + cell.created, 0)} added · ${cells.flat().reduce((sum, cell) => sum + cell.completed, 0)} completed` : `${total} timestamped completions${kind === 'all' && !data.todosLoaded ? ' · Tasks unavailable' : ''}`;
    $('timezone').textContent = Intl.DateTimeFormat().resolvedOptions().timeZone;
  }
  function renderTimeline() {
    dayDate.max = today();
    if (followToday) dayDate.value = dayDate.max;
    const date = dayDate.value, target = $('timeline'); target.replaceChildren();
    if (!model.validDate(date)) return;
    const { events, completed, pending } = model.daySummary(data, date);
    if (events.length) {
      const list = element('ol', undefined, 'insights-timeline-list');
      for (const event of events) {
        const item = element('li'), time = element('time', `${String(event.hour).padStart(2, '0')}:${String(event.minute).padStart(2, '0')}`);
        time.dateTime = new Date(event.completedAt).toISOString();
        item.append(time, element('span', event.kind === 'todo' ? event.label || 'Task completed' : `Focus · ${number(event.minutes || 45)} min`));
        list.appendChild(item);
      }
      target.appendChild(list);
    }
    function renderTags(title, labels) {
      if (!labels.length) return;
      const section = element('div', undefined, 'insights-date-only'), tags = element('div', undefined, 'insights-tags');
      section.appendChild(element('strong', title));
      for (const label of labels) tags.appendChild(element('span', label));
      section.appendChild(tags);
      target.appendChild(section);
    }
    renderTags('Completed', completed);
    if (date <= dayDate.max) renderTags('Still to do', pending);
    if (!target.childElementCount) target.appendChild(element('p', 'No recorded activity', 'insights-empty'));
  }
  function renderTrend() {
    const kind = $('trend-kind').value, weeks = model.weeks(data, kind, through()), svg = $('trend'); svg.replaceChildren();
    const isTodo = kind === 'todo';
    $('trend-todo-legend').hidden = !isTodo;
    const rawMax = Math.max(1, ...weeks.flatMap(w => [w.value || 0, w.created || 0]));
    const max = kind === 'pomodoro' ? rawMax : Math.ceil(rawMax / 3) * 3;
    const x = i => 48 + i * 62, y = n => 194 - n / max * 137;
    for (let i = 0; i <= 3; i++) {
      const value = max * i / 3;
      svgNode(svg, 'line', { x1: 42, y1: y(value), x2: 495, y2: y(value), stroke: '#e0e7eb' });
      svgNode(svg, 'text', { x: 34, y: y(value) + 4, 'text-anchor': 'end', 'font-size': 11, fill: '#667986' }, number(value));
    }
    const series = [{ key: 'value', color: '#117f6c', textColor: '#0d6657', below: false }];
    if (isTodo) series.push({ key: 'created', color: '#5877b8', textColor: '#45629e', below: true });
    for (const { key, color, textColor, below } of series) {
      let path = '', connected = false;
      weeks.forEach((week, i) => {
        if (week[key] === null) { connected = false; return; }
        path += `${connected ? 'L' : 'M'}${x(i)},${y(week[key])}`;
        connected = true;
      });
      svgNode(svg, 'path', { d: path, fill: 'none', stroke: color, 'stroke-width': 3 });
      weeks.forEach((week, i) => {
        const value = week[key];
        if (value === null) return;
        if (below && week.value === value) {
          svgNode(svg, 'circle', { cx: x(i), cy: y(value), r: 6, fill: 'none', stroke: color, 'stroke-width': 2 });
        } else {
          svgNode(svg, 'circle', { cx: x(i), cy: y(value), r: 4, fill: color });
        }
        svgNode(svg, 'text', { x: x(i), y: y(value) + (below ? 17 : -12), 'text-anchor': 'middle', 'font-size': 12, fill: textColor }, number(value));
      });
    }
    weeks.forEach((week, i) => {
      svgNode(svg, 'text', { x: x(i), y: 233, 'text-anchor': 'middle', 'font-size': 10, fill: '#667986' }, pretty(week.start));
    });
    const unit = kind === 'pomodoro' ? 'Focus hours' : kind === 'todo' ? 'Tasks completed' : 'Japanese practice days';
    $('trend-detail').textContent = `${unit} · ${pretty(weeks[0].start)}–${fullDate(weeks[7].end)}${weeks.every(w => w.value === null) ? ' · No recorded totals' : ''}`;
    svg.setAttribute('aria-label', `${isTodo ? 'Tasks added and completed' : unit}: ${weeks.map(w => {
      const value = w.value === null ? 'not recorded' : isTodo ? `${w.created} added, ${w.value} completed` : number(w.value);
      return `${pretty(w.start)}: ${value}`;
    }).join('; ')}`);
  }
  function renderStreaks(end, length) {
    const { longest, shortest } = model.streakLeaderboard(data, end, length);
    $('streaks-date').textContent = 'Through ' + fullDate(end);
    const groups = [
      ['longest', longest, 'No active streaks'],
      ['shortest', shortest, 'No more activities to rank'],
    ];
    for (const [name, activities, empty] of groups) {
      const target = $('streaks-' + name);
      target.replaceChildren();
      if (!activities.length) {
        target.appendChild(element('p', empty, 'insights-empty'));
        continue;
      }
      const list = element('ol', undefined, 'insights-streak-list');
      for (const activity of activities) {
        const item = element('li');
        const row = element('div', undefined, 'insights-streak-row');
        const days = activity.run + (activity.run === 1 ? ' day' : ' days');
        row.append(element('span', activity.label), element('strong', days));
        item.appendChild(row);
        list.appendChild(item);
      }
      target.appendChild(list);
    }
  }
  function render() {
    if (!data) return;
    const end = through(), length = period();
    if (!model.validDate(end) || end > yesterday()) return;
    $('range').textContent = `${fullDate(model.shift(end, 1 - length))}–${fullDate(end)} · Previous ${length} days`;
    renderSpider(); renderWeekdays(); heatCell = null; renderTimes(); renderTrend(); renderStreaks(end, length);
  }
  const privateNodes = ['range', 'spider', 'spider-detail', 'weekdays', 'times', 'time-detail', 'timezone', 'timeline', 'trend', 'trend-detail', 'streaks-date', 'streaks-longest', 'streaks-shortest'];
  function sync() {
    const snapshot = window.CalendarCloud?.insights?.();
    if (!window.CalendarCloud?.loaded || !snapshot) {
      data = null; root.hidden = dayCard.hidden = true; for (const id of privateNodes) $(id).replaceChildren(); return;
    }
    data = model.build(snapshot); root.hidden = dayCard.hidden = false; $('through').max = yesterday(); renderTimeline(); render();
  }
  $('period').addEventListener('change', render);
  $('through').addEventListener('change', () => {
    if (!model.validDate(through()) || through() > yesterday()) $('through').value = yesterday(); render();
  });
  $('weekday-activity').addEventListener('change', () => data && renderWeekdays());
  $('time-kind').addEventListener('change', () => { heatCell = null; if (data) renderTimes(); });
  dayDate.addEventListener('change', () => { followToday = dayDate.value === today(); if (data) renderTimeline(); });
  $('trend-kind').addEventListener('change', () => data && renderTrend());
  window.addEventListener('calendar:cloud', sync);
  window.addEventListener('focus', sync);
  let resize;
  window.addEventListener('resize', () => { window.clearTimeout(resize); resize = window.setTimeout(() => { if (data) renderSpider(); }, 100); });
  window.CalendarInsights = {
    selectDate(date) {
      if (!model.validDate(date) || date > today()) return;
      dayDate.value = date;
      followToday = date === today();
      if (data) renderTimeline();
    },
  };
  sync();
})();
