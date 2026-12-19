(() => {
  'use strict';
  const categories = new Set(['ramen', 'journalCompilation']);

  function dates(date) {
    const monday = new Date(date + 'T00:00:00Z');
    monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    return Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday);
      day.setUTCDate(day.getUTCDate() + index);
      return day.toISOString().slice(0, 10);
    });
  }

  window.WeeklyCheckins = { categories, dates };
})();
