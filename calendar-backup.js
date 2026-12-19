(() => {
  'use strict';
  const categories = ['aiInvestment', 'quietMoment', 'exercised', 'countries','flossing','creatine','ramen','journalCompilation', 'gettysburg', 'burns', 'gettysburgComplete', 'katakana', 'listening', 'kanji'];
  const date = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
  function reward(value) {
    if (!value || !date(value.unlockedOn)) return null;
    return { unlockedOn: value.unlockedOn, openedOn: date(value.openedOn) ? value.openedOn : null };
  }
  function snapshot(completions, storage) {
    const stamps = Object.fromEntries(categories.map(key => [key, Object.fromEntries(
      [...(completions[key] || [])].filter(date).sort().map(day => [day, true])
    )]));
    const kanjiStats = {};
    for (const [day, value] of Object.entries(completions.kanjiStats || {})) {
      if (date(day) && Number.isSafeInteger(value?.answered) && value.answered >= 0
        && Number.isSafeInteger(value.correct) && value.correct >= 0 && value.correct <= value.answered) {
        kanjiStats[day] = { answered: value.answered, correct: value.correct };
      }
    }
    // Fail before any cloud write if a saved collection cannot be read.
    const saved = JSON.parse(storage.getItem('katakana-quest-gacha-v1') || '{}') || {};
    const capsules = { bestStreak: Number.isSafeInteger(saved.bestStreak) && saved.bestStreak >= 0 ? saved.bestStreak : 0, rewards: {}, sushiWeeks: {}, rewardCycles: {} };
    for (const id of ['sushi', 'ramen', 'fuji', 'ikebana']) {
      const item = reward(saved.rewards?.[id]);
      if (item) capsules.rewards[id] = item;
    }
    for (const value of Array.isArray(saved.sushiWeeks) ? saved.sushiWeeks : []) {
      const item = reward(value);
      if (item && Number.isSafeInteger(value.rollIndex) && value.rollIndex >= 0) {
        capsules.sushiWeeks[item.unlockedOn] = { ...item, rollIndex: value.rollIndex, legacy: value.legacy === true };
      }
    }
    for (const [key, value] of Object.entries(saved.rewardCycles || {})) {
      const item = reward(value);
      if (item && ['ramen', 'fuji', 'ikebana'].some(id => key === id + '_' + item.unlockedOn)) capsules.rewardCycles[key] = item;
    }
    return { version: 1, stamps, kanjiStats, dailyCounts: completions.dailyCounts || {}, capsules };
  }
  function mergeReward(previous, incoming) {
    if (!previous) return incoming;
    return { ...incoming, ...previous,
      unlockedOn: [previous.unlockedOn, incoming.unlockedOn].filter(date).sort()[0],
      openedOn: [previous.openedOn, incoming.openedOn].filter(date).sort()[0] || null };
  }
  function merge(previous, incoming) {
    const stamps = {};
    for (const key of categories) stamps[key] = { ...previous?.stamps?.[key], ...incoming.stamps[key] };
    const kanjiStats = { ...previous?.kanjiStats };
    for (const [day, score] of Object.entries(incoming.kanjiStats)) {
      if (!kanjiStats[day] || score.answered > kanjiStats[day].answered) kanjiStats[day] = score;
    }
    const dailyCounts = { ...previous?.dailyCounts };
    for (const [day, counts] of Object.entries(incoming.dailyCounts || {})) {
      if (!date(day)) continue;
      const accuracy = counts.katakanaAccuracy;
      const previousAccuracy = dailyCounts[day]?.katakanaAccuracy;
      dailyCounts[day] = { ...dailyCounts[day] };
      if (Number.isSafeInteger(accuracy?.attempted) && accuracy.attempted > 0 && Number.isSafeInteger(accuracy.correct) && accuracy.correct >= 0 && accuracy.correct <= accuracy.attempted && (!previousAccuracy || accuracy.attempted >= previousAccuracy.attempted)) {
        dailyCounts[day].katakanaAccuracy = { correct: accuracy.correct, attempted: accuracy.attempted, partial: accuracy.partial === true };
      }
      for (const key of ['burns', 'katakana', 'listening', 'kanji']) {
        if (Number.isSafeInteger(counts[key]) && counts[key] >= 0) dailyCounts[day][key] = Math.max(dailyCounts[day][key] || 0, counts[key]);
      }
    }
    const old = previous?.capsules || {};
    const capsules = { ...old,
      bestStreak: Math.max(Number.isSafeInteger(old.bestStreak) ? old.bestStreak : 0, incoming.capsules.bestStreak),
      rewards: { ...old.rewards }, sushiWeeks: Object.fromEntries(Object.values(old.sushiWeeks || {}).filter(item => date(item?.unlockedOn)).map(item => [item.unlockedOn, item])), rewardCycles: { ...old.rewardCycles } };
    for (const field of ['rewards', 'sushiWeeks', 'rewardCycles']) {
      for (const [id, value] of Object.entries(incoming.capsules[field] || {})) capsules[field][id] = mergeReward(capsules[field][id], value);
    }
    return { version: 1, stamps, kanjiStats, dailyCounts, capsules };
  }
  window.CalendarBackup = { snapshot, merge };
})();
