// Scoring. XP rewards showing up and working hard, not body size.
(function () {
  const SET_XP = 10, HARD_BONUS = 5, DAY_BONUS = 50, PR_BONUS = 25, DAILY_SET_CAP = 30;
  const RANKS = [[1, 'Rookie'], [3, 'Iron'], [6, 'Bronze'], [10, 'Silver'], [15, 'Gold'], [21, 'Platinum'], [28, 'Diamond'], [36, 'Titan']];

  // Estimated one-rep max (Epley). Only sets of 12 reps or fewer are reliable enough.
  const e1rm = s => s.weight_kg > 0 && s.reps && s.reps <= 12 ? s.weight_kg * (s.reps === 1 ? 1 : 1 + s.reps / 30) : 0;

  // XP earned per day for one person's sets, oldest first.
  function xpByDay(sets) {
    const best = {}, days = {};
    [...sets].sort((a, b) => a.day.localeCompare(b.day) || String(a.created_at).localeCompare(String(b.created_at))).forEach(s => {
      const d = days[s.day] ||= { xp: DAY_BONUS, n: 0, prs: {} };
      if (++d.n <= DAILY_SET_CAP) d.xp += SET_XP + (s.rir != null && s.rir <= 3 ? HARD_BONUS : 0);
      const m = e1rm(s);
      if (m) {
        // A record counts once per exercise per day, and not on the first day you try it.
        const b = best[s.exercise_id];
        if (b && m > b.max + 0.01 && b.day !== s.day && !d.prs[s.exercise_id]) { d.prs[s.exercise_id] = 1; d.xp += PR_BONUS; }
        if (!b) best[s.exercise_id] = { max: m, day: s.day };
        else if (m > b.max) b.max = m;
      }
    });
    return days;
  }

  // Level n starts at 100 * (n-1)^1.6 XP.
  const floor = n => Math.round(100 * Math.pow(n - 1, 1.6));
  function level(xp) {
    let n = 1;
    while (floor(n + 1) <= xp) n++;
    return { n, into: xp - floor(n), need: floor(n + 1) - floor(n), rank: RANKS.filter(r => r[0] <= n).pop()[1] };
  }

  const monday = (d = new Date()) => { const t = new Date(d); t.setDate(t.getDate() - (t.getDay() + 6) % 7); return localDay(t); };
  // Consecutive weeks with at least one workout. This week not being done yet doesn't break it.
  function streak(sets) {
    const weeks = new Set(sets.map(s => monday(new Date(s.day + 'T12:00'))));
    const t = new Date(); let n = 0;
    if (!weeks.has(monday(t))) t.setDate(t.getDate() - 7);
    while (weeks.has(monday(t))) { n++; t.setDate(t.getDate() - 7); }
    return n;
  }
  // Strength ranks: estimated one-rep max divided by body weight.
  // Thresholds for D, C, B, A, S. A rough guide made for this game, not an official standard.
  const TIERS = ['E', 'D', 'C', 'B', 'A', 'S'];
  const LIFTS = [
    { name: 'Bench press', ids: ['barbell-bench-press-medium-grip'], men: [0.5, 0.75, 1.1, 1.5, 1.9], women: [0.3, 0.5, 0.75, 1, 1.35] },
    { name: 'Squat', ids: ['barbell-squat', 'barbell-full-squat'], men: [0.75, 1.25, 1.5, 2, 2.5], women: [0.5, 0.85, 1.15, 1.5, 1.9] },
    { name: 'Deadlift', ids: ['barbell-deadlift', 'sumo-deadlift'], men: [1, 1.5, 2, 2.5, 3], women: [0.65, 1, 1.35, 1.75, 2.2] },
    { name: 'Overhead press', ids: ['standing-military-press', 'barbell-shoulder-press'], men: [0.35, 0.55, 0.75, 1, 1.25], women: [0.2, 0.35, 0.5, 0.65, 0.85] },
    { name: 'Barbell row', ids: ['bent-over-barbell-row'], men: [0.5, 0.75, 1, 1.25, 1.6], women: [0.3, 0.45, 0.65, 0.85, 1.1] }
  ];
  function strength(sets, body) {
    return LIFTS.map(l => {
      const best = Math.max(0, ...sets.filter(s => l.ids.includes(s.exercise_id)).map(e1rm));
      const marks = l[body.standard].map(r => r * body.weight_kg);
      const tier = best ? marks.filter(m => best >= m - 0.01).length : -1;
      return { name: l.name, id: l.ids[0], best, tier, letter: TIERS[tier] || '?', next: best ? marks[tier] : null, nextLetter: TIERS[tier + 1] };
    });
  }
  window.Game = { e1rm, xpByDay, level, streak, monday, strength, RANKS, floor };
})();
