(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('journal-dialog'), input = $('journal-text'), status = $('journal-status');
  const compilation = $('journal-compilation'), copy = $('journal-copy'), copyStatus = $('journal-copy-status');
  const weeklyHeading = 'weekly summary';
  const savedSections = [
    { heading: 'ideas for today', title: 'Ideas for today', baseline: '', section: $('journal-ideas'), body: $('journal-ideas-text') },
    { heading: 'health summary', title: 'Health summary', baseline: '', section: $('journal-health-summary'), body: $('journal-health-summary-text') },
    { heading: weeklyHeading, title: 'Weekly summary', baseline: '', section: $('journal-weekly-summary'), body: $('journal-weekly-summary-text') },
  ];
  let selected, baseline = '', recapBaseline = '', saving = false, conflict = false;
  const entries = () => window.CalendarCloud?.entries() || {};
  const combine = (values, until) => Object.keys(values).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date) && date < until && typeof values[date] === 'string' && values[date].trim()).sort()
    .map(date => `${date}\n${values[date]}`).join('\n\n');
  const isSunday = date => new Date(date + 'T12:00:00').getDay() === 0;
  const canEdit = () => window.CalendarCloud?.diaryReady === true;
  const sectionDirty = field => field.body.value !== field.baseline;
  const textareaText = value => value.replace(/\r\n?|[\u2028\u2029]/g, '\n');
  const sectionText = (sections, heading) => textareaText(sections?.get(heading) || '');
  const dirty = () => input.value !== baseline || savedSections.some(sectionDirty);
  const hasConflict = entry => (input.value !== baseline && textareaText(entry.journal) !== baseline)
    || savedSections.some(field => sectionDirty(field) && sectionText(entry.sections, field.heading) !== field.baseline);
  const conflictMessage = 'This entry changed on another device. Copy your draft, then reload to see the saved entry.';
  function splitEntry(text) {
    // Match headings line by line so formatting characters in generated text
    // do not affect classification or the offsets used to preserve saved text.
    const headings = [];
    let blankStart;
    for (const line of text.matchAll(/([^\r\n\u2028\u2029]*)(?:\r\n|[\r\n\u2028\u2029]|$)/g)) {
      const label = line[1].replace(/\p{Cf}/gu, '').trim();
      if (!label) {
        blankStart ??= line.index;
        continue;
      }
      const heading = label
        .replace(/^#{1,6}\s*/, '')
        .replace(/[*_:：]/g, '')
        .trim()
        .replace(/\s+/g, ' ')
        .toLowerCase();
      if (savedSections.some(field => field.heading === heading)) {
        headings.push({ name: heading, start: blankStart ?? line.index, end: line.index + line[0].length });
      }
      blankStart = undefined;
    }
    const journal = headings.length ? text.slice(0, headings[0].start).replace(/[\r\n\u2028\u2029]+$/, '') : text;
    const sections = new Map(), blocks = [];
    for (const [index, heading] of headings.entries()) {
      const body = text.slice(heading.end, headings[index + 1]?.start).trim();
      const name = heading.name;
      blocks.push({ name, raw: text.slice(index === 0 ? journal.length : heading.start, headings[index + 1]?.start) });
      if (!body) continue;
      sections.set(name, sections.has(name) ? sections.get(name) + '\n\n' + body : body);
    }
    return { journal, sections, blocks };
  }
  function readEntry(date, text, weekly = window.CalendarCloud?.weeklySummary?.(date)) {
    const entry = splitEntry(text);
    if (typeof weekly === 'string') entry.sections.set(weeklyHeading, weekly);
    return entry;
  }
  function updateSectionVisibility() {
    const today = window.CalendarHistory.dateKey(new Date());
    for (const field of savedSections) {
      const matchesDate = field.heading === weeklyHeading ? isSunday(selected) && selected <= today
        : field.heading === 'ideas for today' ? selected === today : selected < today;
      field.section.hidden = !window.CalendarCloud?.signedIn || !matchesDate || (!field.baseline && !field.body.value);
    }
  }
  function showSavedSections(sections, reset = false) {
    for (const field of savedSections) {
      if (reset || !sectionDirty(field)) {
        field.body.value = field.baseline = sectionText(sections, field.heading);
      }
    }
    updateSectionVisibility();
  }
  function withSections(value, blocks, edits) {
    for (const block of blocks) {
      if (edits.some(({ heading }) => heading === block.name)) continue;
      const separator = value && !/^[^\S\r\n\u2028\u2029]*[\r\n\u2028\u2029]/.test(block.raw) ? '\n\n' : '';
      value += separator + block.raw;
    }
    for (const { title, value: body } of edits) {
      if (body.trim()) value = value.replace(/(?:[ \t]*\r?\n)+$/, '') + (value.trim() ? '\n\n' : '') + '## ' + title + '\n' + body.trim();
    }
    return value;
  }
  function stamps() {
    if (selected) {
      window.CalendarHistory?.renderDayStamps(selected, $('journal-stamps'));
      window.CalendarHistory?.renderDayCheckins(selected, $('journal-checkins'), $('journal-checkin-status'));
    }
  }
  function combined() {
    if (!selected) return;
    const sunday = isSunday(selected);
    $('journal-combined').hidden = !sunday || !window.CalendarCloud?.signedIn;
    if (compilation.value === recapBaseline) compilation.value = recapBaseline = sunday ? textareaText(combine(entries(), selected)) : '';
    copy.disabled = !compilation.value;
  }
  function permission() {
    input.readOnly = !canEdit();
    compilation.readOnly = !canEdit();
    for (const { body } of savedSections) body.readOnly = !canEdit();
    $('journal-save').hidden = !canEdit();
    $('journal-save').disabled = saving || conflict || !dirty();
    $('journal-save').textContent = saving ? 'Saving…' : 'Save entry';
    if (!canEdit()) status.textContent = window.CalendarCloud?.signedIn ? 'Reconnecting. Your draft is still here.' : '';
  }
  async function save() {
    if (!selected || saving || conflict || !canEdit() || !dirty()) return;
    if (!window.CalendarCloud.writable) {
      status.textContent = 'Not saved yet. Reconnect, then retry.';
      permission();
      return;
    }
    const date = selected, value = input.value, expected = entries()[date] || '';
    const weekly = window.CalendarCloud.weeklySummary?.(date);
    const saved = readEntry(date, expected, weekly);
    if (hasConflict(saved)) {
      conflict = true;
      status.textContent = conflictMessage;
      permission();
      return;
    }
    const edits = savedSections.filter(sectionDirty).map(field => ({ heading: field.heading, title: field.title, value: field.body.value }));
    const weeklyEdit = typeof weekly === 'string' ? edits.find(edit => edit.heading === weeklyHeading) : undefined;
    const inlineEdits = edits.filter(edit => edit !== weeklyEdit);
    const text = value === baseline && !inlineEdits.length ? expected
      : withSections(value === baseline ? saved.journal : value, saved.blocks, inlineEdits);
    saving = true; status.textContent = 'Saving…'; permission();
    const ok = weeklyEdit
      ? await window.CalendarCloud.saveEntry(date, text, expected, { value: weeklyEdit.value, expected: weekly })
      : await window.CalendarCloud.saveEntry(date, text, expected);
    saving = false;
    if (date !== selected) return;
    const current = readEntry(date, ok ? text : entries()[date] || '');
    if (ok) {
      if (input.value === value) input.value = textareaText(current.journal);
      baseline = textareaText(current.journal);
      for (const field of savedSections) {
        const edit = edits.find(({ heading }) => heading === field.heading);
        const unchanged = field.body.value === (edit ? edit.value : field.baseline);
        field.baseline = sectionText(current.sections, field.heading);
        if (unchanged) field.body.value = field.baseline;
      }
      updateSectionVisibility();
      status.textContent = dirty() ? 'You have more unsaved changes. Click Save entry when ready.' : 'Saved to Firebase.';
    } else {
      conflict = hasConflict(current);
      status.textContent = conflict ? conflictMessage : 'Could not save. Your draft is still here. Retry when connected.';
    }
    permission();
  }
  function open(date) {
    const entry = readEntry(date, entries()[date] || '');
    selected = date; baseline = textareaText(entry.journal); conflict = false;
    showSavedSections(entry.sections, true);
    $('journal-text').hidden = !window.CalendarCloud?.signedIn;
    document.querySelector?.('label[for="journal-text"]')?.toggleAttribute('hidden', !window.CalendarCloud?.signedIn);
    window.CalendarInsights?.selectDate(date);
    input.value = baseline;
    compilation.value = recapBaseline = '';
    copyStatus.textContent = '';
    $('journal-title').textContent = new Date(date + 'T12:00:00').toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
    status.textContent = canEdit() ? 'Click Save entry when you are ready.' : '';
    stamps(); combined(); permission(); dialog.showModal();
    if ($('journal-combined').hidden) input.focus();
  }
  function close() {
    if (saving || dirty()) {
      status.textContent = saving ? 'Please wait while your entry saves.' : 'Your draft has unsaved changes. Click Save entry before closing.';
      return;
    }
    dialog.close(); selected = undefined;
  }
  function onEdit() {
    status.textContent = dirty() ? 'Unsaved changes. Click Save entry when ready.' : 'No unsaved changes.';
    permission();
  }
  input.addEventListener('input', onEdit);
  for (const { body } of savedSections) body.addEventListener('input', onEdit);
  $('journal-save').addEventListener('click', () => void save());
  $('journal-close').addEventListener('click', close);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  compilation.addEventListener('input', () => {
    copy.disabled = !compilation.value;
    copyStatus.textContent = '';
  });
  copy.addEventListener('click', async () => {
    const date = selected;
    try {
      await navigator.clipboard.writeText(compilation.value);
      if (dialog.open && date === selected) copyStatus.textContent = 'Copied.';
    } catch {
      if (dialog.open && date === selected) copyStatus.textContent = 'Could not copy.';
    }
  });
  window.addEventListener('beforeunload', event => {
    if (selected && dirty()) { event.preventDefault(); event.returnValue = ''; }
  });
  window.addEventListener('calendar:cloud', () => {
    if (!selected) return;
    if (!canEdit()) {
      if (window.CalendarCloud?.signedIn) { stamps(); permission(); return; }
      showSavedSections(undefined, true);
      if (input.hidden) { stamps(); return; }
      dialog.close(); selected = undefined; input.value = ''; compilation.value = recapBaseline = ''; copyStatus.textContent = ''; return;
    }
    const entry = readEntry(selected, entries()[selected] || '');
    if (!saving) {
      showSavedSections(entry.sections);
      if (input.value === baseline) input.value = baseline = textareaText(entry.journal);
    }
    stamps(); combined(); permission();
  });
  window.addEventListener('focus', () => { if (selected) updateSectionVisibility(); });
  window.addEventListener('calendar:cloud-status', stamps);
  window.CalendarJournal = {
    combine,
    decorate(cell, date, sunday) {
      const button = document.createElement('button'); button.type = 'button'; button.className = 'journal-day';
      const hasEntry = Boolean(entries()[date]?.trim());
      button.setAttribute('aria-label', window.CalendarCloud?.signedIn ? `Open stamps and ${sunday ? 'combined entries' : 'daily entry'} for ${date}` : `Open stamps for ${date}`);
      button.addEventListener('click', () => open(date));
      cell.appendChild(button);
      if (hasEntry) {
        let stamps = cell.querySelector('.day-stamps');
        if (!stamps) {
          stamps = document.createElement('div'); stamps.className = 'day-stamps';
          stamps.setAttribute('aria-hidden', 'true'); cell.appendChild(stamps);
        }
        const stamp = document.createElement('span'); stamp.className = 'day-stamp stamp-journal';
        const icon = document.createElement('img'); icon.src = 'assets/journal.svg'; icon.alt = ''; icon.width = 28; icon.height = 28;
        stamp.appendChild(icon); stamps.appendChild(stamp);
        button.setAttribute('aria-label', `Saved entry for ${date}${sunday ? '; combine earlier entries' : ''}`);
      }
    },
  };
})();
