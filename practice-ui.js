(() => {
  'use strict';
  const activityKey = 'gettysburg-activity-v1';
  const read = (key) => { try { return JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch { return {}; } };
  window.PracticeUI = {
    notice(message) { this.win(message, false); },
    win(message = '', celebrate = true) {
      const banner = document.querySelector('#answer-win');
      if (!banner) return;
      banner.hidden = false;
      banner.classList.toggle('is-learning', !celebrate);
      const copy = document.createElement('span');
      copy.className = 'answer-win-copy';
      if (celebrate) {
        const label = document.createElement('strong');
        label.className = 'answer-win-label';
        label.textContent = 'Correct';
        copy.append(label);
      }
      if (message) {
        const detail = document.createElement('span');
        detail.className = 'answer-win-detail';
        detail.textContent = message;
        copy.append(detail);
      }
      const icon = document.createElement('span');
      icon.className = 'answer-win-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = celebrate ? '✓' : '×';
      banner.replaceChildren(copy, icon);
      window.clearTimeout(this.winTimer);
      window.clearTimeout(this.winHideTimer);
      banner.classList.remove('play-win', 'is-exiting');
      void banner.offsetWidth;
      banner.classList.add('play-win');
      this.winTimer = window.setTimeout(() => {
        banner.classList.remove('play-win');
        banner.classList.add('is-exiting');
        this.winHideTimer = window.setTimeout(() => { banner.hidden = true; }, 350);
      }, celebrate ? 2000 : 4000);
    },
    hats() {
      const days = new Set(Object.keys(read(activityKey)).filter((key) => /^\d{4}-\d{2}-\d{2}$/.test(key)));
      const saved = read('gettysburg-practice-v1');
      (Array.isArray(saved.completions) ? saved.completions : []).forEach((entry) => { if (entry && entry.date) days.add(entry.date); });
      return days;
    },
    recordActivity() {
      const date = new Date();
      const key = [date.getFullYear(), String(date.getMonth()+1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
      const days = read(activityKey);
      if (!days[key]) { days[key] = true; localStorage.setItem(activityKey, JSON.stringify(days)); }
    },
  };
})();
