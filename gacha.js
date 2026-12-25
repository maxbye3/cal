(() => {
  'use strict';

  const STORAGE_KEY = 'katakana-quest-gacha-v1';
  const REWARDS = [
    { id: 'ramen', days: 14, name: 'Ramen' },
    { id: 'fuji', days: 30, name: 'Glowforge material' },
    { id: 'ikebana', days: 60, name: 'Ikebana' },
  ];
  const elements = {
    streak: document.querySelector('#practice-streak'),
    best: document.querySelector('#best-streak'),
    link: document.querySelector('#gacha-link'),
    announcement: document.querySelector('#gacha-announcement'),
    sushi: document.querySelector('#sushi-capsule'),
    sushiNext: document.querySelector('#sushi-next'),
    sushiShelf: document.querySelector('#sushi-shelf'),
    sushiList: document.querySelector('#sushi-collection'),
    celebration: document.querySelector('#capsule-celebration'),
    celebrationTitle: document.querySelector('#celebration-title'),
    celebrationMessage: document.querySelector('#celebration-message'),
    celebrationDismiss: document.querySelector('#celebration-dismiss'),
    celebrationView: document.querySelector('#celebration-view'),
  };
  let state = load();
  let currentStreak = 0;
  let lastCompletionDay = null;
  let shownSushiDate = null;
  let hasUpdated = false;
  let celebrationTimeout = null;

  function dayNumber(key) {
    if (typeof key !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(key)) return null;
    const [year, month, day] = key.split('-').map(Number);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (date.toISOString().slice(0, 10) !== key) return null;
    return date.getTime() / 86400000;
  }

  function dateKey() {
    const date = new Date();
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
  }

  function load() {
    try {
      const saved = window.CALENDAR_FIREBASE_ONLY ? window.CalendarCloud?.capsules() || {} : JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
      const rewards = {};
      [...REWARDS, { id: 'sushi' }].forEach(({ id }) => {
        const reward = saved.rewards?.[id];
        if (reward && dayNumber(reward.unlockedOn) !== null) {
          rewards[id] = { unlockedOn: reward.unlockedOn, openedOn: dayNumber(reward.openedOn) !== null ? reward.openedOn : null };
        }
      });
      const sushiWeeks = [];
      const seen = new Set();
      if (Array.isArray(saved.sushiWeeks)) saved.sushiWeeks.forEach((reward) => {
        if (!reward || dayNumber(reward.unlockedOn) === null || seen.has(reward.unlockedOn)
          || !Number.isInteger(reward.rollIndex) || reward.rollIndex < 0) return;
        seen.add(reward.unlockedOn);
        sushiWeeks.push({
          unlockedOn: reward.unlockedOn,
          openedOn: dayNumber(reward.openedOn) !== null ? reward.openedOn : null,
          rollIndex: reward.rollIndex, legacy: reward.legacy === true,
        });
      });
      // Keep an already opened original sushi illustration as a legacy collectible.
      if (!sushiWeeks.length && rewards.sushi) {
        sushiWeeks.push({ ...rewards.sushi, rollIndex: 0, legacy: Boolean(rewards.sushi.openedOn) });
      }
      return {
        version: saved.version,
        bestStreak: Number.isInteger(saved.bestStreak) && saved.bestStreak >= 0 ? saved.bestStreak : 0,
        rewards, sushiWeeks,
        rewardCycles: Object.fromEntries(Object.entries(saved.rewardCycles || {}).filter(([key, reward]) =>
          REWARDS.some(({ id }) => key === id + '_' + reward?.unlockedOn) && dayNumber(reward?.unlockedOn) !== null)
          .map(([key, reward]) => [key, { unlockedOn: reward.unlockedOn, openedOn: dayNumber(reward.openedOn) !== null ? reward.openedOn : null }])),
      };
    } catch {
      return { bestStreak: 0, rewards: {}, sushiWeeks: [], rewardCycles: {} };
    }
  }

  async function save() {
    state.version = 2;
    // Preserve the original first-capsule record alongside the weekly collection.
    const first = state.sushiWeeks[0];
    if (first) state.rewards.sushi = { unlockedOn: first.unlockedOn, openedOn: first.openedOn };
    if (window.CALENDAR_FIREBASE_ONLY) {
      const saved = await window.CalendarCloud?.saveCapsules(state);
      state = load();
      return Boolean(saved);
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    return true;
  }

  function announce(message) {
    elements.announcement.textContent = message;
    elements.announcement.hidden = false;
  }

  function hideCelebration() {
    elements.celebration.hidden = true;
    if (celebrationTimeout !== null) window.clearTimeout(celebrationTimeout);
    celebrationTimeout = null;
  }

  function celebrate(count, names, streak) {
    hideCelebration();
    elements.celebrationTitle.textContent = count === 1 ? 'Capsule unlocked!' : count + ' capsules unlocked!';
    elements.celebrationMessage.textContent = names.join(' + ') + ' · ' + streak + '-day streak';
    elements.celebration.hidden = false;
    celebrationTimeout = window.setTimeout(() => {
      // Keep the buttons available while someone is using the notification by keyboard.
      if (!elements.celebration.contains(document.activeElement)) hideCelebration();
    }, 6500);
  }

  function openCalendar() {
    hideCelebration();
    window.dispatchEvent(new Event('gacha:calendar'));
  }

  elements.link?.addEventListener('click', (event) => {
    event.preventDefault();
    openCalendar();
  });
  elements.celebrationView.addEventListener('click', openCalendar);
  elements.celebrationDismiss.addEventListener('click', () => {
    hideCelebration();
    document.querySelector('#gacha-title').focus();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !elements.celebration.hidden) {
      const wasFocused = elements.celebration.contains(document.activeElement);
      hideCelebration();
      if (wasFocused) document.querySelector('#gacha-title').focus();
    }
  });

  function roll(reward) {
    return reward.legacy ? { name: 'Salmon nigiri', src: 'assets/sushi.svg' } : window.SushiRolls.get(reward.rollIndex);
  }

  function entries(id) {
    if (id === 'sushi') return state.sushiWeeks;
    return [state.rewards[id], ...Object.entries(state.rewardCycles)
      .filter(([key]) => key.startsWith(id + '_')).map(([, reward]) => reward)].filter(Boolean);
  }

  function pendingReward(id) {
    return entries(id).filter(reward => !reward.openedOn)
      .sort((a, b) => a.unlockedOn.localeCompare(b.unlockedOn))[0];
  }

  function progress(id, streak, day = dayNumber(dateKey())) {
    const collected = entries(id).map(reward => dayNumber(reward.openedOn)).filter(value => value !== null);
    return collected.length ? Math.max(0, Math.min(streak, day - Math.max(...collected))) : streak;
  }

  function remaining(id, days) {
    // An unstamped today cannot advance the countdown.
    return Math.max(0, days - progress(id, currentStreak, lastCompletionDay ?? dayNumber(dateKey())));
  }

  function renderCard(id, reward, name, milestone, days) {
    const ready = Boolean(reward);
    const detail = ready ? 'Ready to collect' : remaining(id, days) + (remaining(id, days) === 1 ? ' day to unlock' : ' days to unlock');
    const button = document.querySelector('#' + id + '-capsule');
    button.disabled = !ready || Boolean(window.CALENDAR_FIREBASE_ONLY && !window.CalendarCloud?.writable);
    button.classList.toggle('is-ready', ready);
    button.classList.remove('is-opened');
    button.setAttribute('aria-label', ready ? 'Open your ' + name.toLowerCase() + ' capsule: ' + milestone : name + ' capsule: ' + detail);
    document.querySelector('#' + id + '-food').hidden = true;
    document.querySelector('#' + id + '-status').textContent = ready ? 'Tap to open' : 'Locked';
    document.querySelector('#' + id + '-detail').textContent = detail;
  }

  function nextRollIndex() {
    return state.sushiWeeks.length ? Math.max(...state.sushiWeeks.map(reward => reward.rollIndex)) + 1 : 0;
  }

  function renderSushi() {
    const reward = pendingReward('sushi');
    shownSushiDate = reward?.unlockedOn || null;
    const collectible = reward ? roll(reward) : window.SushiRolls.get(nextRollIndex());
    const milestone = 'Week ' + ((reward?.rollIndex ?? nextRollIndex()) + 1) + ' sushi';
    document.querySelector('#sushi-name').textContent = collectible.name;
    document.querySelector('#sushi-milestone').textContent = milestone;
    document.querySelector('#sushi-food').setAttribute('src', collectible.src);
    renderCard('sushi', reward, collectible.name, milestone, 7);
    elements.sushiNext.hidden = true;
    const opened = state.sushiWeeks.filter((entry) => entry.openedOn);
    elements.sushiShelf.hidden = !opened.length;
    document.querySelector('#sushi-collected-count').textContent = opened.length + (opened.length === 1 ? ' roll' : ' rolls');
    elements.sushiList.replaceChildren();
    opened.forEach((entry) => {
      const collectible = roll(entry);
      const item = document.createElement('li');
      const illustration = document.createElement('img');
      illustration.setAttribute('src', collectible.src);
      illustration.setAttribute('alt', '');
      illustration.setAttribute('width', '80');
      illustration.setAttribute('height', '80');
      const label = document.createElement('strong');
      label.textContent = collectible.name;
      const number = document.createElement('span');
      number.textContent = 'Week ' + (entry.rollIndex + 1) + ' reward';
      item.append(illustration, label, number);
      elements.sushiList.appendChild(item);
    });
  }

  function render(current) {
    currentStreak = current;
    if (elements.streak) elements.streak.textContent = current + ' day streak';
    if (elements.best) elements.best.textContent = 'Best: ' + state.bestStreak + (state.bestStreak === 1 ? ' day' : ' days');
    const ready = REWARDS.filter(({ id }) => pendingReward(id)).length
      + state.sushiWeeks.filter((reward) => !reward.openedOn).length;
    if (elements.link) elements.link.textContent = ready ? 'Calendar · ' + ready + ' to open ↗' : 'Calendar rewards ↗';
    renderSushi();
    REWARDS.forEach(({ id, days, name }) => renderCard(id, pendingReward(id), name, days + '-day streak reward', days));
  }

  async function update(completions) {
    if (window.CALENDAR_FIREBASE_ONLY && !window.CalendarCloud?.loaded) { state = load(); hasUpdated = false; hideCelebration(); lastCompletionDay = null; render(0); return; }
    const initialUpdate = !hasUpdated;
    state = load();
    const today = dayNumber(dateKey());
    const dates = [...new Set([...completions.katakana, ...completions.listening, ...completions.kanji, ...(completions.gettysburg || []), ...(completions.burns || []), ...(completions.gettysburgComplete || []), ...(completions.aiInvestment || []), ...(completions.quietMoment || []), ...(completions.exercised || []), ...(completions.countries || []), ...(completions.flossing || []), ...(completions.creatine || []), ...(completions.ramen || []), ...(completions.journalCompilation || [])])]
      .filter((key) => dayNumber(key) !== null && dayNumber(key) <= today).sort();
    let run = 0;
    let previous = null;
    let changed = state.version !== 2;
    let sushiUnlocked = 0;
    const unlocked = [];
    dates.forEach((key) => {
      const day = dayNumber(key);
      run = previous !== null && day === previous + 1 ? run + 1 : 1;
      previous = day;
      if (run > state.bestStreak) {
        state.bestStreak = run;
        changed = true;
      }
      [{ id: 'sushi', days: 7, name: 'Sushi' }, ...REWARDS].forEach(({ id, days, name }) => {
        if (pendingReward(id) || progress(id, run, day) < days) return;
        const reward = { unlockedOn: key, openedOn: null };
        if (id === 'sushi') {
          state.sushiWeeks.push({ ...reward, rollIndex: nextRollIndex(), legacy: false });
          sushiUnlocked += 1;
        } else {
          if (!state.rewards[id]) state.rewards[id] = reward;
          else state.rewardCycles[id + '_' + key] = reward;
          unlocked.push(name);
        }
        changed = true;
      });
    });
    if (changed && (!window.CALENDAR_FIREBASE_ONLY || window.CalendarCloud?.writable) && !await save()) { render(currentStreak); return; }
    const current = previous !== null && previous >= today - 1 ? run : 0;
    lastCompletionDay = previous;
    render(current);
    const rewardCount = sushiUnlocked + unlocked.length;
    if (sushiUnlocked) unlocked.unshift(sushiUnlocked === 1 ? 'Sushi' : sushiUnlocked + ' sushi');
    if (unlocked.length) {
      if (!initialUpdate) celebrate(rewardCount, unlocked, current);
      else announce('Achievement unlocked! ' + unlocked.join(' and ') + ' capsule' + (rewardCount > 1 ? 's are' : ' is') + ' ready to open.');
    }
    hasUpdated = true;
  }

  elements.sushi.addEventListener('click', async () => {
    if (window.CALENDAR_FIREBASE_ONLY && !window.CalendarCloud?.writable) return;
    state = load();
    const reward = state.sushiWeeks.find((entry) => entry.unlockedOn === shownSushiDate);
    if (!reward || reward.openedOn) return;
    reward.openedOn = dateKey();
    if (!await save()) { render(currentStreak); return; }
    render(currentStreak);
    announce(roll(reward).name + ' collected! Your sushi shelf is saved to Firebase.');
    elements.announcement.focus();
  });
  REWARDS.forEach(({ id, name }) => {
    document.querySelector('#' + id + '-capsule').addEventListener('click', async () => {
      if (window.CALENDAR_FIREBASE_ONLY && !window.CalendarCloud?.writable) return;
      state = load();
      const reward = pendingReward(id);
      if (!reward || reward.openedOn) return;
      reward.openedOn = dateKey();
      if (!await save()) { render(currentStreak); return; }
      render(currentStreak);
      announce(name + ' collected! Your keepsake is saved to Firebase.');
      elements.announcement.focus();
    });
  });

  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY) {
      state = load();
      render(currentStreak);
    }
  });

  window.PracticeGacha = { update };
})();
