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
  const period = () => Number($('period').value);
  const through = () => $('through').value;
  let data = null, selectedCategory = null, heatCell = null;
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
  const balanceModes = root.querySelectorAll('[name="insights-balance-mode"]');
  const balanceSeries = [
    { key: 'current', label: 'This week', color: '#117f6c' },
    { key: 'previous', label: 'Previous week', color: '#4569a8', dash: '7 5' },
    { key: 'average', label: '12-week average', color: '#794ea0', dash: '1 5' },
  ];
  const axisButtons = new Map(model.habitCategories.map(category => {
    const button = element('button', undefined, `insights-balance-axis axis-${category.key}`);
    const icon = element('img');
    icon.src = `assets/${category.icon}.svg`;
    icon.alt = '';
    button.type = 'button';
    button.setAttribute('aria-controls', 'insights-spider-detail');
    button.append(icon, element('span', category.label), element('strong'));
    button.addEventListener('click', () => {
      selectedCategory = selectedCategory === category.key ? null : category.key;
      renderBalance();
    });
    $('balance-chart').appendChild(button);
    return [category.key, button];
  }));
  const percent = score => score === null ? '—' : `${Math.round(score)}%`;
  const amount = (value, unit) => `${number(value)} ${unit}${value === 1 ? '' : 's'}`;
  const averageLabel = count => `${count}-week average`;
  const changeText = (current, baseline) => {
    if (current === null || baseline === null) return '—';
    const change = Math.round(current - baseline);
    return `${change > 0 ? '+' : ''}${change} pp`;
  };
  function renderRadar(categories, series) {
    const svg = $('spider');
    const center = 128, radius = 114;
    const axes = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    const point = (i, score) => axes[i].map(direction => center + direction * radius * score / 100);
    svg.replaceChildren();
    for (const level of [25, 50, 75, 100]) {
      svgNode(svg, 'polygon', { points: axes.map((_, i) => point(i, level).join(',')).join(' '),
        fill: 'none', stroke: '#d9e5e6' });
      svgNode(svg, 'text', { x: center + 4, y: point(0, level)[1] + 3, class: 'insights-ring-label' }, `${level}%`);
    }
    for (const [[x1, y1], [x2, y2]] of [[point(0, 100), point(2, 100)], [point(1, 100), point(3, 100)]]) {
      svgNode(svg, 'line', { x1, y1, x2, y2, stroke: '#d9e5e6' });
    }
    for (const { key, color, dash } of series) {
      const points = categories.map((category, index) => category[key] === null ? null : point(index, category[key]));
      let path = '';
      points.forEach((start, i) => {
        const next = points[(i + 1) % points.length];
        if (start && next) path += `M${start.join(',')}L${next.join(',')}`;
      });
      const style = { stroke: color, 'stroke-width': key === 'current' ? 3.6 : 2.5, 'stroke-linecap': 'round' };
      if (dash) style['stroke-dasharray'] = dash;
      if (points.every(Boolean)) {
        svgNode(svg, 'polygon', { ...style, points: points.map(p => p.join(',')).join(' '), fill: key === 'current' ? '#117f6c23' : 'none' });
      } else {
        svgNode(svg, 'path', { ...style, d: path, fill: 'none' });
      }
      const marked = new Set();
      for (const p of points.filter(Boolean)) {
        if (marked.has(p.join(','))) continue;
        marked.add(p.join(','));
        svgNode(svg, 'circle', { cx: p[0], cy: p[1], r: key === 'current' ? 3.7 : 3,
          fill: key === 'current' ? color : 'none', stroke: color });
      }
    }
  }
  function renderBalanceTable(categories, series, label) {
    const table = element('table', undefined, 'insights-balance-table');
    const head = table.createTHead().insertRow();
    for (const title of ['Category', ...series.map(item => label(item.key))]) {
      const cell = element('th', title);
      cell.scope = 'col';
      head.appendChild(cell);
    }
    const body = table.createTBody();
    for (const category of categories) {
      const row = body.insertRow(), name = element('th', category.label);
      name.scope = 'row';
      row.appendChild(name);
      for (const { key } of series) {
        const cell = row.insertCell();
        cell.appendChild(element('strong', percent(category[key])));
        if (key === 'average' && category.sampleSize) {
          cell.appendChild(element('span', averageLabel(category.sampleSize)));
        }
        if (key !== 'current' && category[key] !== null && category.current !== null) {
          const change = changeText(category.current, category[key]);
          const difference = element('span', change);
          difference.setAttribute('aria-label', `${change.replace(' pp', ' percentage points')}, this week versus ${key === 'average' ? averageLabel(category.sampleSize) : 'previous week'}`);
          cell.appendChild(difference);
        }
      }
    }
    $('balance-table').replaceChildren(table);
  }
  function renderBalanceDetail(category, series, label, mode) {
    const target = $('spider-detail');
    target.hidden = !category;
    target.replaceChildren();
    if (!category) return;
    const title = element('h4', category.label);
    title.id = 'insights-balance-detail-title';
    target.appendChild(title);
    const list = element('div', undefined, 'insights-habit-list');
    for (const habit of category.habits) {
      const article = element('article', undefined, 'insights-habit');
      article.appendChild(element('h5', habit.label));
      const metrics = element('dl');
      const metric = (name, value) => {
        const group = element('div');
        group.append(element('dt', name), element('dd', value));
        metrics.appendChild(group);
      };
      const unit = habit.dailyTarget ? 'point' : 'day';
      metric(habit.dailyTarget ? 'Points earned' : 'Completed days', habit.current?.logged ?? 'Unavailable');
      if (habit.dailyTarget) metric('Daily target', amount(habit.dailyTarget, unit));
      metric('Weekly target', habit.dailyTarget ? amount(habit.goal, unit) : habit.goal);
      if (mode === 'pace') metric('Due so far', habit.dailyTarget ? amount(habit.due, unit) : habit.due);
      metric('Score', habit.denominator ? percent(habit.current?.score ?? null) : 'Nothing due yet');
      metric(habit.dailyTarget ? 'Bonus points' : 'Bonus days', habit.current?.bonus ?? '—');
      for (const { key } of series.slice(1)) {
        const record = habit[key];
        const value = record ? [
          amount(record.logged, unit),
          record.score === null ? 'Nothing due yet' : percent(record.score),
          ...(record.bonus ? [`${number(record.bonus)} bonus`] : []),
        ].join(' · ') : '—';
        metric(key === 'average' && category.sampleSize ? averageLabel(category.sampleSize) : label(key), value);
      }
      article.appendChild(metrics);
      list.appendChild(article);
    }
    target.appendChild(list);
  }
  function balanceSummary(balance, series) {
    const habits = balance.categories.flatMap(category => category.habits);
    if (balance.day === 0 && !habits.some(habit => habit.current?.logged)) return 'New week — nothing logged yet';
    for (const key of ['average', 'previous']) {
      if (!series.some(item => item.key === key)) continue;
      const comparable = balance.categories.filter(category => category[key] !== null && category.current !== null);
      if (!comparable.length) continue;
      const difference = entry => entry.current - entry[key];
      const ranked = comparable.slice().sort((a, b) => difference(a) - difference(b));
      const category = Math.round(difference(ranked[0])) < 0 ? ranked[0] : ranked.at(-1);
      const change = Math.round(difference(category));
      if (!change) return 'Habit balance is in line with the selected comparison.';
      // Each habit uses the same history and weight as its category score.
      const habitDifference = habit => habit.current.score - habit[key].score;
      const drivers = category.habits.filter(habit => habit.denominator);
      drivers.sort((a, b) => Math.sign(change) * (habitDifference(b) - habitDifference(a)));
      const habit = drivers[0];
      const weekday = new Date(today() + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long' });
      const baseline = key === 'average' ? `your usual ${weekday}` : `last ${weekday}`;
      const direction = change < 0 ? 'below' : 'above';
      const past = key === 'average' ? 'usually' : 'last week';
      const unit = habit.dailyTarget ? 'point' : 'day';
      const logged = amount(habit.current.logged, unit), previous = amount(habit[key].logged, unit);
      return `${category.label} is ${Math.abs(change)} percentage points ${direction} ${baseline}. ${habit.label} logged ${logged} (${habit.denominator} due) versus ${previous} ${past}.`;
    }
    const scores = habits.map(habit => habit.current?.score).filter(Number.isFinite);
    if (!scores.length) return '';
    const average = scores.reduce((sum, score) => sum + score, 0) / scores.length;
    return `${percent(average)} average score across ${scores.length} habits.`;
  }
  function renderBalance() {
    if (!data) return;
    const mode = [...balanceModes].find(input => input.checked).value;
    const balance = model.weeklyHabitBalance(data, today(), mode), { categories } = balance;
    const previous = $('balance-previous').checked, average = $('balance-average').checked;
    const series = balanceSeries.filter(({ key }) => key === 'current'
      || (key === 'previous' ? previous : average) && categories.some(category => category[key] !== null));
    const samples = [...new Set(categories.map(category => category.sampleSize).filter(Boolean))];
    const label = key => key === 'average' && samples.length
      ? samples.length === 1 ? averageLabel(samples[0]) : 'Average (up to 12 weeks)'
      : balanceSeries.find(item => item.key === key).label;
    $('balance-average-label').textContent = label('average');
    $('balance-range').textContent = `${pretty(balance.start)}–${fullDate(balance.end)} · Today in progress`;
    const coverage = [];
    const unavailable = [!data.todosLoaded && 'Tasks', !data.diaryReady && 'Journalling'].filter(Boolean);
    if (unavailable.length) coverage.push(`Data unavailable for ${unavailable.join(' and ')}.`);
    if (previous && categories.some(category => category.previous === null)) {
      coverage.push(series.some(item => item.key === 'previous')
        ? 'Some categories lack previous-week tracking coverage.'
        : 'Previous week unavailable because tracking coverage is incomplete.');
    }
    if (average && categories.some(category => !category.sampleSize)) {
      coverage.push(samples.length ? 'Some categories have no comparable weeks.' : 'Average unavailable because there are no comparable weeks.');
    }
    $('balance-coverage').textContent = coverage.join(' ');
    $('balance-coverage').hidden = !coverage.length;
    for (const category of categories) {
      const button = axisButtons.get(category.key);
      button.lastChild.textContent = percent(category.current);
      button.setAttribute('aria-label', `${category.label}, ${category.current === null ? 'score unavailable' : percent(category.current)}`);
      button.setAttribute('aria-expanded', String(selectedCategory === category.key));
    }
    renderRadar(categories, series);
    renderBalanceTable(categories, series, label);
    renderBalanceDetail(categories.find(category => category.key === selectedCategory), series, label, mode);
    $('balance-summary').textContent = balanceSummary(balance, series);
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
    renderWeekdays(); heatCell = null; renderTimes(); renderTrend(); renderStreaks(end, length);
  }
  const privateNodes = ['range', 'spider', 'spider-detail', 'balance-range', 'balance-table', 'balance-coverage', 'balance-summary', 'weekdays', 'times', 'time-detail', 'timezone', 'timeline', 'trend', 'trend-detail', 'streaks-date', 'streaks-longest', 'streaks-shortest'];
  function sync() {
    const snapshot = window.CalendarCloud?.insights?.();
    if (!window.CalendarCloud?.loaded || !snapshot) {
      data = null;
      root.hidden = dayCard.hidden = true;
      for (const id of privateNodes) $(id).replaceChildren();
      for (const button of axisButtons.values()) {
        button.lastChild.textContent = '';
        button.removeAttribute('aria-label');
      }
      $('balance-average-label').textContent = '12-week average';
      return;
    }
    data = model.build(snapshot); root.hidden = dayCard.hidden = false; $('through').max = yesterday(); renderTimeline(); renderBalance(); render();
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
  for (const control of [...balanceModes, $('balance-previous'), $('balance-average')]) {
    control.addEventListener('change', renderBalance);
  }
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
