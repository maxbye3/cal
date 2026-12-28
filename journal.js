(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const dialog = $('journal-dialog'), input = $('journal-text'), status = $('journal-status');
  const compilation = $('journal-compilation'), copy = $('journal-copy'), copyStatus = $('journal-copy-status');
  const savedSections = [
    { heading: 'ideas for today', section: $('journal-ideas'), body: $('journal-ideas-text') },
    { heading: 'health summary', section: $('journal-health-summary'), body: $('journal-health-summary-text') },
  ];
  let selected, baseline = '', recapBaseline = '', saving = false, conflict = false;
  const entries = () => window.CalendarCloud?.entries() || {};
  const combine = (values, until) => Object.keys(values).filter(date => /^\d{4}-\d{2}-\d{2}$/.test(date) && date < until && typeof values[date] === 'string' && values[date].trim()).sort()
    .map(date => `${date}\n${values[date]}`).join('\n\n');
  const canEdit = () => window.CalendarCloud?.diaryReady === true;
  function splitEntry(text) {
    // Keep the original appended text intact when saving the editable journal.
    const headings = [...text.matchAll(/^(?:[ \t]*\r?\n)*[ \t]*(?:#{1,6}[ \t]+)?(?:\*\*(Health summary|Ideas for today):?\*\*:?|(Health summary|Ideas for today):?)[ \t]*\r?\n/gim)];
    const sections = new Map();
    for (const [index, heading] of headings.entries()) {
      const body = text.slice(heading.index + heading[0].length, headings[index + 1]?.index).trim();
      if (!body) continue;
      const name = (heading[1] || heading[2]).toLowerCase();
      sections.set(name, sections.has(name) ? sections.get(name) + '\n\n' + body : body);
    }
    if (!sections.size) return { journal: text, suffix: '', sections };
    const journal = text.slice(0, headings[0].index).replace(/(?:\r?\n)+$/, '');
    return { journal, suffix: text.slice(journal.length), sections };
  }
  function showSavedSections(sections) {
    for (const { heading, section, body } of savedSections) {
      const text = sections?.get(heading) || '';
      body.textContent = text;
      section.hidden = !text;
    }
  }
  function stamps() {
    if (selected) {
      window.CalendarHistory?.renderDayStamps(selected, $('journal-stamps'));
      window.CalendarHistory?.renderDayCheckins(selected, $('journal-checkins'), $('journal-checkin-status'));
    }
  }
  function combined() {
    if (!selected) return;
    const sunday = new Date(selected + 'T12:00:00').getDay() === 0;
    $('journal-combined').hidden = !sunday || !window.CalendarCloud?.signedIn;
    if (compilation.value === recapBaseline) compilation.value = recapBaseline = sunday ? combine(entries(), selected) : '';
    copy.disabled = !compilation.value;
  }
  function permission() {
    input.readOnly = !canEdit();
    compilation.readOnly = !canEdit();
    $('journal-save').hidden = !canEdit();
    $('journal-save').disabled = saving || conflict || input.value === baseline;
    $('journal-save').textContent = saving ? 'Saving…' : 'Save entry';
    if (!canEdit()) status.textContent = window.CalendarCloud?.signedIn ? 'Reconnecting. Your draft is still here.' : '';
  }
  async function save() {
    if (!selected || saving || conflict || !canEdit() || input.value === baseline) return;
    if (!window.CalendarCloud.writable) {
      status.textContent = 'Not saved yet. Reconnect, then retry.';
      permission();
      return;
    }
    const date = selected, value = input.value, expected = entries()[date] || '';
    const saved = splitEntry(expected);
    if (saved.journal !== baseline) {
      conflict = true;
      status.textContent = 'This entry changed on another device. Copy your draft, then reload to see the saved entry.';
      permission();
      return;
    }
    const separator = value && saved.suffix && !saved.suffix.startsWith('\n') && !saved.suffix.startsWith('\r\n') ? '\n\n' : '';
    saving = true; status.textContent = 'Saving…'; permission();
    const ok = await window.CalendarCloud.saveEntry(date, value + separator + saved.suffix, expected);
    saving = false;
    if (date !== selected) return;
    if (ok) {
      baseline = value;
      status.textContent = input.value === baseline ? 'Saved to Firebase.' : 'You have more unsaved changes. Click Save entry when ready.';
    } else {
      conflict = splitEntry(entries()[date] || '').journal !== baseline;
      status.textContent = conflict ? 'This entry changed on another device. Copy your draft, then reload to see the saved entry.' : 'Could not save. Your draft is still here. Retry when connected.';
    }
    permission();
  }
  function open(date) {
    const entry = splitEntry(entries()[date] || '');
    selected = date; baseline = entry.journal; conflict = false;
    showSavedSections(entry.sections);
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
    if (saving || input.value !== baseline) {
      status.textContent = saving ? 'Please wait while your entry saves.' : 'Your draft has unsaved changes. Click Save entry before closing.';
      return;
    }
    dialog.close(); selected = undefined;
  }
  input.addEventListener('input', () => {
    status.textContent = input.value === baseline ? 'No unsaved changes.' : 'Unsaved changes. Click Save entry when ready.';
    permission();
  });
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
    if (selected && input.value !== baseline) { event.preventDefault(); event.returnValue = ''; }
  });
  window.addEventListener('calendar:cloud', () => {
    if (!selected) return;
    if (!canEdit()) {
      if (window.CalendarCloud?.signedIn) { stamps(); permission(); return; }
      showSavedSections();
      if (input.hidden) { stamps(); return; }
      dialog.close(); selected = undefined; input.value = ''; compilation.value = recapBaseline = ''; copyStatus.textContent = ''; return;
    }
    const entry = splitEntry(entries()[selected] || '');
    showSavedSections(entry.sections);
    if (!saving && input.value === baseline) input.value = baseline = entry.journal;
    stamps(); combined(); permission();
  });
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
