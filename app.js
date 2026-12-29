(function () {
  const $ = (s, el = document) => el.querySelector(s);
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const app = $('#app'), sheet = $('#sheet');
  const LB = 2.2046226218;
  const MUSCLES = ['chest', 'shoulders', 'triceps', 'biceps', 'forearms', 'lats', 'middle back', 'traps', 'lower back', 'neck', 'abdominals', 'glutes', 'quadriceps', 'hamstrings', 'calves', 'abductors', 'adductors'];
  const EQUIP = ['Barbell', 'Dumbbell', 'Machine', 'Smith machine', 'Cable', 'Bodyweight', 'Kettlebell', 'Band', 'EZ bar', 'Trap bar', 'Medicine ball', 'Swiss ball', 'Foam roller', 'Other'];
  const POPULAR = ['barbell-bench-press-medium-grip', 'barbell-incline-bench-press-medium-grip', 'barbell-squat', 'barbell-deadlift', 'standing-military-press', 'bent-over-barbell-row', 'wide-grip-lat-pulldown', 'pullups', 'dumbbell-bicep-curl', 'triceps-pushdown', 'side-lateral-raise', 'leg-press', 'romanian-deadlift', 'lying-leg-curls', 'leg-extensions', 'barbell-hip-thrust', 'standing-calf-raises', 'hanging-leg-raise'];

  let me = null, data = null, body = null, tab = 'train', byId = new Map();
  const view = { section: 'board', q: '', muscle: '', equip: '', board: 'xp', period: 'week', lift: '' };

  const profile = () => data.profiles.find(p => p.id === me);
  const unit = () => profile().unit;
  const toUnit = kg => Math.round((unit() === 'lb' ? kg * LB : kg) * 10) / 10;
  const toKg = v => Math.round((unit() === 'lb' ? v / LB : v) * 1000) / 1000;
  const mine = () => data.sets.filter(s => s.user_id === me);
  const exercise = id => byId.get(id) || { id, n: 'Unknown exercise', m: '', e: '', k: 'reps' };
  const fmtDay = d => d === localDay() ? 'Today' : new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });
  const sum = a => a.reduce((x, y) => x + y, 0);
  const totalXp = sets => sum(Object.values(Game.xpByDay(sets)).map(d => d.xp));

  function indexExercises() {
    const custom = data.custom.map(c => ({ id: c.id, n: c.name, m: c.muscle, e: c.equipment, k: c.kind, custom: true }));
    byId = new Map(window.EXERCISES.concat(custom).map(e => [e.id, e]));
  }

  const imgSrc = (e, i = 0) => IMG_BASE + e.img.split('/').map(encodeURIComponent).join('/') + '/' + i + '.jpg';
  const thumb = e => e.img
    ? `<img class="thumb" loading="lazy" alt="" src="${esc(imgSrc(e))}">`
    : `<span class="thumb blank">${esc(e.n[0])}</span>`;

  function describe(s) {
    const e = exercise(s.exercise_id);
    if (e.k === 'time') return `${s.seconds} s`;
    if (e.k === 'cardio') return `${Math.round(s.seconds / 6) / 10} min${s.km ? ` · ${s.km} km` : ''}`;
    const w = s.weight_kg > 0 ? `${toUnit(s.weight_kg)} ${unit()} × ` : '';
    return `${w}${s.reps} reps${s.rir != null ? ` · RIR ${s.rir}` : ''}`;
  }

  function toast(msg, ms = 2600) {
    const t = $('#toast');
    t.textContent = msg;
    // Re-opening the popover puts it above the log sheet.
    if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); }
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.hidePopover?.(), ms);
  }

  /* ---------- body measurements (private) ---------- */
  const times = kg => `${Math.round(kg / body.weight_kg * 100) / 100}× BW`;
  // A multiple of body weight only makes sense when the number is the whole load on one bar.
  const barLift = e => ['Barbell', 'Smith machine', 'Trap bar', 'EZ bar'].includes(e.e);

  function bodyFields(u, b) {
    const inches = b?.height_cm ? Math.round(b.height_cm / 2.54) : null;
    const num = (name, label, value, min, max) => `<label>${label}<input name="${name}" type="number" inputmode="decimal" step="any" min="${min}" max="${max}" required value="${value ?? ''}"></label>`;
    return (u === 'lb'
        ? `<div class="row">${num('ft', 'Height (ft)', inches && Math.floor(inches / 12), 3, 8)}${num('inch', 'Inches', inches == null ? null : inches % 12, 0, 11)}</div>`
        : num('cm', 'Height (cm)', b?.height_cm, 100, 250))
      + num('weight', `Body weight (${u})`, b ? Math.round(b.weight_kg * (u === 'lb' ? LB : 1) * 10) / 10 : null, 1, 800)
      + `<label>Rank against<select name="standard"><option value="men">Men's marks</option><option value="women" ${b?.standard === 'women' ? 'selected' : ''}>Women's marks</option></select></label>`;
  }

  function readBody(f, u) {
    const weight_kg = Math.round((u === 'lb' ? f.weight / LB : Number(f.weight)) * 100) / 100;
    const height_cm = Math.round((u === 'lb' ? (Number(f.ft) * 12 + Number(f.inch)) * 2.54 : Number(f.cm)) * 10) / 10;
    if (!(weight_kg >= 25 && weight_kg <= 350)) throw new Error('Check your body weight.');
    if (!(height_cm >= 100 && height_cm <= 250)) throw new Error('Check your height.');
    return { weight_kg, height_cm, standard: f.standard };
  }

  /* ---------- sign in and join ---------- */
  function authScreen(mode = 'login') {
    $('#nav').hidden = true;
    app.innerHTML = `<div class="auth">
      <img src="icon-192.png" alt="" class="logo"><h1>LiftQuest</h1>
      <p class="muted">Log your lifts. Level up. Beat your friends.</p>
      <form id="f" class="card">
        ${mode === 'new'
          ? '<label>New password<input name="password" type="password" minlength="6" required autocomplete="new-password"></label>'
          : `<label>Email<input name="email" type="email" required autocomplete="email"></label>
             <label>Password<input name="password" type="password" minlength="6" required autocomplete="${mode === 'login' ? 'current-password' : 'new-password'}"></label>`}
        <button class="primary">${{ login: 'Log in', signup: 'Create account', new: 'Save password' }[mode]}</button>
        <p class="error" id="err"></p>
      </form>
      ${mode === 'new' ? '' : `<button class="link" id="swap">${mode === 'login' ? 'New here? Create an account' : 'I already have an account'}</button>`}
      ${mode === 'login' ? '<button class="link" id="forgot">Forgot password</button>' : ''}</div>`;
    $('#swap')?.addEventListener('click', () => authScreen(mode === 'login' ? 'signup' : 'login'));
    $('#forgot')?.addEventListener('click', async () => {
      const email = $('[name=email]').value;
      if (!email) return $('#err').textContent = 'Type your email first.';
      try { await Store.resetPassword(email); $('#err').textContent = 'Reset link sent. Check your email.'; }
      catch (e) { $('#err').textContent = e.message; }
    });
    submit($('#f'), async f => {
      if (mode === 'new') await Store.setPassword(f.password);
      else await (mode === 'login' ? Store.signIn(f.email, f.password) : Store.signUp(f.email, f.password));
      await start();
    });
  }

  function joinScreen(existing) {
    $('#nav').hidden = true;
    app.innerHTML = `<div class="auth">
      <img src="icon-192.png" alt="" class="logo"><h1>${existing ? 'Your measurements' : 'Create your player'}</h1>
      ${Store.demo ? '<p class="note">Demo mode: nothing is shared and your data stays on this device. Set up Supabase (SETUP.md) to play with friends.</p>' : ''}
      <form id="f" class="card">
        ${existing ? '' : '<label>Name on the leaderboard<input name="name" maxlength="24" required></label>'}
        ${existing || Store.demo ? '' : '<label>Crew invite code<input name="code" required autocapitalize="none" autocomplete="off"></label>'}
        <label>Units<select name="unit" id="unit"><option value="kg">kg and cm</option><option value="lb" ${existing?.unit === 'lb' ? 'selected' : ''}>lb and feet</option></select></label>
        <div id="measure">${bodyFields(existing?.unit || 'kg')}</div>
        <p class="small muted">Height and weight are private. Friends can't see them.</p>
        <button class="primary">Start</button><p class="error" id="err"></p>
      </form>
      ${Store.demo ? '' : '<button class="link" id="out">Log out</button>'}</div>`;
    $('#unit').addEventListener('change', e => { $('#measure').innerHTML = bodyFields(e.target.value); });
    $('#out')?.addEventListener('click', async () => { await Store.signOut(); authScreen(); });
    submit($('#f'), async f => {
      const measured = readBody(f, f.unit);
      if (!existing) await Store.join(f.name.trim(), f.code?.trim());
      await Store.updateProfile({ unit: f.unit });
      await Store.setBody(measured);
      await start();
    });
  }

  // Disables the button while working, so a double tap can't save twice.
  function submit(form, fn) {
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = form.querySelector('button.primary'), err = form.querySelector('.error');
      if (btn.disabled) return;
      btn.disabled = true; if (err) err.textContent = '';
      try { await fn(Object.fromEntries(new FormData(form))); }
      catch (e) { if (err) err.textContent = e.message; else toast(e.message); }
      btn.disabled = false;
    });
  }

  /* ---------- screens ---------- */
  function render() {
    $('#nav').hidden = false;
    document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.tab === tab));
    ({ train, library, ranks, profile: me_ })[tab]();
  }

  function hud() {
    const sets = mine(), xp = totalXp(sets), l = Game.level(xp);
    return `<header class="card hud">
      <div class="badge ${l.rank.toLowerCase()}"><small>LV</small>${l.n}</div>
      <div class="grow"><div class="row"><b>${esc(profile().name)}</b><span class="muted">${l.rank}</span></div>
        <div class="xp"><i style="width:${Math.round(100 * l.into / l.need)}%"></i></div>
        <div class="row small muted"><span>${l.into} / ${l.need} XP</span><span>${Game.streak(sets)} week streak</span></div></div></header>`;
  }

  function workout(day, sets) {
    const groups = new Map();
    [...sets].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at))).forEach(s => {
      if (!groups.has(s.exercise_id)) groups.set(s.exercise_id, []);
      groups.get(s.exercise_id).push(s);
    });
    return [...groups].map(([id, list]) => {
      const e = exercise(id);
      return `<button class="card item" data-open="${esc(id)}">${thumb(e)}<span class="grow"><b>${esc(e.n)}</b>
        <span class="small muted">${list.map(s => esc(describe(s))).join('<br>')}</span></span></button>`;
    }).join('');
  }

  function train() {
    const today = mine().filter(s => s.day === localDay());
    const earned = Game.xpByDay(mine())[localDay()]?.xp || 0;
    const waiting = Store.pending();
    app.innerHTML = `${hud()}
      ${Store.demo ? '<p class="note">Demo mode. The other players are samples.</p>' : ''}
      ${waiting ? `<p class="note">${waiting} set(s) waiting for signal.</p>` : ''}
      <div class="row head"><h2>Today's quest</h2><span class="gold">+${earned} XP</span></div>
      ${today.length ? workout(localDay(), today) : '<p class="empty">No sets yet. Pick an exercise to start.</p>'}
      <button class="primary wide" data-go="library">Add exercise</button>`;
  }

  function library() {
    app.innerHTML = `<h2>Exercises</h2>
      <input id="q" type="search" placeholder="Search, e.g. incline bench" value="${esc(view.q)}">
      <div class="row filters">
        <select id="muscle"><option value="">All muscles</option>${MUSCLES.map(m => `<option ${m === view.muscle ? 'selected' : ''}>${m}</option>`).join('')}</select>
        <select id="equip"><option value="">All equipment</option>${EQUIP.map(m => `<option ${m === view.equip ? 'selected' : ''}>${m}</option>`).join('')}</select>
      </div>
      <div id="results"></div>
      <button class="wide" id="custom">Can't find it? Create your own</button>`;
    $('#q').addEventListener('input', e => { view.q = e.target.value; results(); });
    $('#muscle').addEventListener('change', e => { view.muscle = e.target.value; results(); });
    $('#equip').addEventListener('change', e => { view.equip = e.target.value; results(); });
    $('#custom').addEventListener('click', customSheet);
    results();
  }

  function results(limit = 40) {
    const words = view.q.toLowerCase().split(/\s+/).filter(Boolean);
    const recent = [...mine()].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).map(s => s.exercise_id);
    const order = [...new Set([...recent, ...POPULAR])];
    const rank = e => { const i = order.indexOf(e.id); return i < 0 ? order.length : i; };
    const list = [...byId.values()].filter(e => {
      const text = `${e.n} ${e.f || ''} ${e.e} ${e.m}`.toLowerCase().replace(/-/g, ' ');
      return (!view.muscle || e.m === view.muscle) && (!view.equip || e.e === view.equip) && words.every(w => text.includes(w.replace(/-/g, ' ')));
    }).sort((a, b) => rank(a) - rank(b) || (b.f ? 1 : 0) - (a.f ? 1 : 0) || a.n.localeCompare(b.n));
    $('#results').innerHTML = list.slice(0, limit).map(e => `<button class="card item" data-open="${esc(e.id)}">${thumb(e)}
        <span class="grow"><b>${esc(e.n)}</b><span class="small muted">${esc(e.e)} · ${esc(e.m)}</span></span></button>`).join('')
      + (list.length > limit ? `<button class="wide" id="more">Show more (${list.length - limit})</button>` : '')
      + (list.length ? '' : '<p class="empty">Nothing matches. You can create it below.</p>');
    $('#more')?.addEventListener('click', () => results(limit + 80));
  }

  const tabs = () => `<div class="chips">${[['board', 'Leaderboard'], ['mine', 'My ranks']].map(([v, t]) => `<button class="${view.section === v ? 'on' : ''}" data-set="section" data-v="${v}">${t}</button>`).join('')}</div>`;

  function myRanks() {
    const l = Game.level(totalXp(mine()));
    app.innerHTML = `${tabs()}
      <h2>Strength ranks</h2>
      ${Game.strength(mine(), body).map(r => `<button class="card item" data-open="${r.id}"><span class="tier t${r.letter === '?' ? 'none' : r.letter}">${r.letter}</span>
        <span class="grow"><b>${r.name}</b><span class="small muted">${!r.best ? 'Log a set of 12 reps or fewer to get ranked'
          : `Est. max ${toUnit(r.best)} ${unit()} (${times(r.best)})${r.nextLetter ? ` · ${r.nextLetter} rank at ${toUnit(r.next)} ${unit()}` : ' · top rank'}`}</span></span></button>`).join('')}
      <p class="small muted">From E (start) to S (elite), based on your estimated one-rep max compared with your body weight. Barbell lifts only. A rough guide, not an official standard. Keep your weight up to date in the Me tab.</p>
      <h2>Level ranks</h2>
      <div class="card">${Game.RANKS.map(([n, name]) => `<div class="row line ${name === l.rank ? 'gold' : 'muted'}"><span>${name}${name === l.rank ? ' (you)' : ''}</span><span>Level ${n} · ${Game.floor(n).toLocaleString()} XP</span></div>`).join('')}</div>`;
  }

  function ranks() {
    if (view.section === 'mine') return myRanks();
    const since = view.period === 'week' ? Game.monday() : view.period === 'month' ? localDay().slice(0, 8) + '01' : '0000';
    const lifted = [...new Set(data.sets.filter(s => Game.e1rm(s)).map(s => s.exercise_id))].sort((a, b) => exercise(a).n.localeCompare(exercise(b).n));
    if (!lifted.includes(view.lift)) view.lift = lifted.includes(POPULAR[0]) ? POPULAR[0] : lifted[0] || '';
    const rows = data.profiles.map(p => {
      const all = data.sets.filter(s => s.user_id === p.id), now = all.filter(s => s.day >= since);
      let score;
      if (view.board === 'xp') score = sum(Object.entries(Game.xpByDay(all)).filter(([d]) => d >= since).map(([, v]) => v.xp));
      else if (view.board === 'volume') score = toUnit(sum(now.map(s => (s.weight_kg || 0) * (s.reps || 0))));
      else if (view.board === 'days') score = new Set(now.map(s => s.day)).size;
      else score = toUnit(Math.max(0, ...now.filter(s => s.exercise_id === view.lift).map(Game.e1rm)));
      return { p, score, level: Game.level(totalXp(all)) };
    }).sort((a, b) => b.score - a.score || a.p.name.localeCompare(b.p.name));
    const suffix = { xp: 'XP', volume: unit(), days: 'days', lift: unit() }[view.board];
    const chips = (key, opts) => `<div class="chips">${opts.map(([v, t]) => `<button class="${view[key] === v ? 'on' : ''}" data-set="${key}" data-v="${v}">${t}</button>`).join('')}</div>`;
    app.innerHTML = `${tabs()}<div class="row head"><h2>Leaderboard</h2><button class="link" id="refresh">Refresh</button></div>
      ${chips('board', [['xp', 'XP'], ['lift', 'Strength'], ['volume', 'Volume'], ['days', 'Workouts']])}
      ${chips('period', [['week', 'This week'], ['month', 'This month'], ['all', 'All time']])}
      ${view.board === 'lift' ? (lifted.length ? `<select id="lift">${lifted.map(id => `<option value="${esc(id)}" ${id === view.lift ? 'selected' : ''}>${esc(exercise(id).n)}</option>`).join('')}</select>
        <p class="small muted">Estimated one-rep max from sets of 12 reps or fewer.</p>` : '<p class="empty">No weighted lifts logged yet.</p>') : ''}
      <ol class="board">${rows.map((r, i) => `<li class="card ${r.p.id === me ? 'mine' : ''}">
        <span class="place p${r.score ? i + 1 : 0}">${i + 1}</span>
        <span class="grow"><b>${esc(r.p.name)}</b><span class="small muted">Lv ${r.level.n} ${r.level.rank}</span></span>
        <b>${r.score.toLocaleString()} <small class="muted">${suffix}</small></b></li>`).join('')}</ol>`;
    $('#lift')?.addEventListener('change', e => { view.lift = e.target.value; ranks(); });
    $('#refresh').addEventListener('click', () => reload().then(() => toast('Up to date')));
  }

  function me_() {
    const sets = mine(), days = [...new Set(sets.map(s => s.day))].sort().reverse();
    const best = {}, heavy = {};
    sets.forEach(s => {
      const m = Game.e1rm(s); if (m > (best[s.exercise_id] || 0)) best[s.exercise_id] = m;
      if (s.reps && s.weight_kg > (heavy[s.exercise_id] || 0)) heavy[s.exercise_id] = Number(s.weight_kg);
    });
    const prs = Object.entries(best).sort((a, b) => b[1] - a[1]);
    app.innerHTML = `${hud()}
      <div class="stats"><div class="card"><b>${days.length}</b><span>workouts</span></div><div class="card"><b>${sets.length}</b><span>sets</span></div>
        <div class="card"><b>${Math.round(toUnit(sum(sets.map(s => (s.weight_kg || 0) * (s.reps || 0))))).toLocaleString()}</b><span>${unit()} lifted</span></div></div>
      <details class="card"><summary>How XP works</summary><p class="small muted">10 XP per set, +5 if you finish with RIR 3 or less, +50 for each day you train, +25 for beating an earlier best. Set XP stops after 30 sets a day. Levels go Rookie, Iron, Bronze, Silver, Gold, Platinum, Diamond, Titan.</p></details>
      <h2>Records</h2>${prs.length ? `<div class="card">${prs.slice(0, 10).map(([id, m]) => `<div class="row line"><span class="grow">${esc(exercise(id).n)}<span class="small muted">Heaviest ${toUnit(heavy[id])} ${unit()}${barLift(exercise(id)) ? ` · <span class="gold">${times(heavy[id])}</span>` : ''}</span></span><b>${toUnit(m)} ${unit()}</b></div>`).join('')}<p class="small muted">Estimated one-rep max.</p></div>` : '<p class="empty">Log a weighted set to get your first record.</p>'}
      <h2>History</h2>${days.slice(0, 30).map(d => `<details class="card"><summary>${fmtDay(d)} · ${sets.filter(s => s.day === d).length} sets</summary>${workout(d, sets.filter(s => s.day === d))}</details>`).join('') || '<p class="empty">Your past workouts show up here.</p>'}
      <h2>Your body</h2><form id="mybody" class="card">${bodyFields(unit(), body)}<p class="small muted">Private. Only you can see this.</p><button class="primary wide">Save</button><p class="error"></p></form>
      <h2>Settings</h2><div class="card"><div class="row"><span>Units</span><div class="chips">${['kg', 'lb'].map(u => `<button class="${unit() === u ? 'on' : ''}" data-unit="${u}">${u}</button>`).join('')}</div></div></div>
      <button class="wide" id="out">${Store.demo ? 'Reset demo' : 'Log out'}</button>`;
    submit($('#mybody'), async f => {
      const measured = readBody(f, unit());
      await Store.setBody(measured);
      body = measured;
      render(); toast('Saved');
    });
    $('#out').addEventListener('click', async () => {
      if (Store.demo && !$('#out').dataset.sure) { $('#out').dataset.sure = 1; $('#out').textContent = 'Tap again to erase demo data'; return; }
      await Store.signOut(); me = null; body = null; tab = 'train'; Store.demo ? joinScreen() : authScreen();
    });
  }

  /* ---------- log sheet ---------- */
  function openSheet(html) {
    sheet.innerHTML = `<button class="close" aria-label="Close">×</button>${html}`;
    if (!sheet.open) sheet.showModal();
    sheet.scrollTop = 0;
    $('.close', sheet).addEventListener('click', () => sheet.close());
  }
  sheet.addEventListener('close', () => { clearInterval(openSheet.anim); if (me) render(); });

  function logSheet(id, draft) {
    const e = exercise(id);
    const history = mine().filter(s => s.exercise_id === id).sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const today = history.filter(s => s.day === localDay());
    const lastDay = history.filter(s => s.day !== localDay()).map(s => s.day).sort().pop();
    const last = history.filter(s => s.day === lastDay);
    // Pre-fill from the set just done, or the matching set last time.
    const p = today[today.length - 1] || last[0];
    const d = draft || (p ? { weight: p.weight_kg != null ? toUnit(p.weight_kg) : '', reps: p.reps, rir: p.rir, sec: p.seconds, min: p.seconds && Math.round(p.seconds / 6) / 10, km: p.km } : {});
    const variants = e.f ? [...byId.values()].filter(x => x.f === e.f) : [];
    const stepper = (name, label, value, step, extra) => `<label>${label}<span class="stepper">
      <button type="button" data-step="-${step}">−</button><input name="${name}" type="number" inputmode="decimal" step="any" min="0" value="${value ?? ''}" ${extra || ''}><button type="button" data-step="${step}">+</button></span></label>`;
    const fields = e.k === 'time' ? stepper('sec', 'Seconds', d.sec, 5, 'required')
      : e.k === 'cardio' ? stepper('min', 'Minutes', d.min, 1, 'required') + stepper('km', 'Distance (km)', d.km, 0.5)
      : stepper('weight', `${e.e === 'Bodyweight' ? 'Added weight' : 'Weight'} (${unit()})`, d.weight, unit() === 'kg' ? 2.5 : 5)
        + stepper('reps', 'Reps', d.reps, 1, 'required')
        + `<label>RIR (reps left in the tank)<select name="rir"><option value="">–</option>${[0, 1, 2, 3, 4, 5].map(n => `<option value="${n}" ${d.rir === n ? 'selected' : ''}>${n}${n === 0 ? ' (failure)' : n === 5 ? ' or more' : ''}</option>`).join('')}</select></label>`;
    openSheet(`
      ${e.img ? `<img class="demo" id="demo" alt="How to do ${esc(e.n)}" src="${esc(imgSrc(e))}">` : '<p class="note">No photo for this one.</p>'}
      ${e.a ? '<p class="small muted">Photo shows a similar variation.</p>' : ''}
      <h2>${esc(e.n)}</h2><p class="small muted">${esc(e.e)} · ${esc(e.m)}</p>
      ${variants.length > 1 ? `<div class="variants">${variants.map(v => `<button class="${v.id === id ? 'on' : ''}" data-variant="${esc(v.id)}">${thumb(v)}<span>${esc(v.n)}</span></button>`).join('')}</div>` : ''}
      <h3>${today.length ? `Set ${today.length + 1}` : 'First set'}</h3>
      ${last.length ? `<p class="small muted">Last time (${fmtDay(lastDay)}): ${last.map(s => esc(describe(s))).join(', ')}</p>` : ''}
      <form id="log">${fields}<button class="primary wide">Log set</button><p class="error"></p></form>
      ${today.map((s, i) => `<div class="row line"><span>Set ${i + 1}: ${esc(describe(s))}</span><button class="link" data-del="${esc(s.id)}">Delete</button></div>`).join('')}`);

    clearInterval(openSheet.anim);
    if (e.img) {
      // Alternate between the start and end position.
      let frame = 0;
      openSheet.anim = setInterval(() => { const img = $('#demo'); if (img) img.src = imgSrc(e, frame = 1 - frame); }, 1200);
    }
    $('.variants .on', sheet)?.scrollIntoView({ block: 'nearest', inline: 'center' });
    sheet.scrollTop = 0;

    const form = $('#log');
    form.querySelectorAll('[data-step]').forEach(b => b.addEventListener('click', () => {
      const input = b.parentElement.querySelector('input');
      input.value = Math.max(0, Math.round((Number(input.value) + Number(b.dataset.step)) * 100) / 100);
    }));
    submit(form, async f => {
      const num = v => v === '' || v == null ? null : Number(v);
      const set = { id: crypto.randomUUID(), exercise_id: id, day: localDay(), created_at: new Date().toISOString(), weight_kg: null, reps: null, rir: null, seconds: null, km: null };
      if (e.k === 'time') set.seconds = Math.round(num(f.sec));
      else if (e.k === 'cardio') { set.seconds = Math.round(num(f.min) * 60); set.km = num(f.km); }
      else { set.weight_kg = toKg(num(f.weight) || 0); set.reps = Math.round(num(f.reps)); set.rir = num(f.rir); }
      if (e.k === 'reps' ? !(set.reps >= 1) : !(set.seconds >= 1)) throw new Error('Enter a number above zero.');
      const before = totalXp(mine());
      let pr = '';
      if (e.k === 'reps' && set.weight_kg > 0) {
        const heaviest = Math.max(0, ...history.filter(s => s.reps).map(s => Number(s.weight_kg) || 0));
        const est = Math.max(0, ...history.map(Game.e1rm));
        const lifted = `${toUnit(set.weight_kg)} ${unit()} × ${set.reps}`;
        const share = barLift(e) ? `, ${times(set.weight_kg).replace('BW', 'your body weight')}` : '';
        if (set.weight_kg > heaviest + 0.01) pr = `New PR! ${lifted}${share}`;
        else if (Game.e1rm(set) > est + 0.01) pr = `Rep PR! ${lifted}${share}`;
      }
      const sent = await Store.addSet(set);
      data.sets.push({ ...set, user_id: me });
      const after = totalXp(mine()), up = Game.level(after).n > Game.level(before).n;
      const xpNote = up ? `Level up! You're level ${Game.level(after).n}` : `+${after - before} XP${sent ? '' : ' (will sync later)'}`;
      toast(pr ? `${pr} · ${xpNote}` : xpNote, pr ? 5000 : 2600);
      logSheet(id);
    });
    sheet.querySelectorAll('[data-variant]').forEach(b => b.addEventListener('click', () => logSheet(b.dataset.variant)));
    sheet.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => {
      try { await Store.deleteSet(b.dataset.del); data.sets = data.sets.filter(s => s.id !== b.dataset.del); logSheet(id); }
      catch (err) { toast(err.message); }
    }));
  }

  function customSheet() {
    openSheet(`<h2>New exercise</h2><form id="new">
      <label>Name<input name="name" maxlength="60" required value="${esc(view.q)}"></label>
      <label>Muscle<select name="muscle">${MUSCLES.map(m => `<option>${m}</option>`).join('')}</select></label>
      <label>Equipment<select name="equipment">${EQUIP.map(m => `<option>${m}</option>`).join('')}</select></label>
      <label>You log it by<select name="kind"><option value="reps">Weight and reps</option><option value="time">Time</option><option value="cardio">Time and distance</option></select></label>
      <button class="primary wide">Create</button><p class="error"></p></form>`);
    submit($('#new'), async f => {
      const c = { id: 'custom-' + crypto.randomUUID(), name: f.name.trim(), muscle: f.muscle, equipment: f.equipment, kind: f.kind };
      await Store.addCustom(c);
      if (!data.custom.some(x => x.id === c.id)) data.custom.push(c);
      indexExercises(); logSheet(c.id);
    });
  }

  /* ---------- events and startup ---------- */
  document.addEventListener('click', async ev => {
    const b = ev.target.closest('button');
    if (!b || !me) return;
    if (b.dataset.tab || b.dataset.go) { tab = b.dataset.tab || b.dataset.go; render(); scrollTo(0, 0); }
    else if (b.dataset.open) logSheet(b.dataset.open);
    else if (b.dataset.set) { view[b.dataset.set] = b.dataset.v; ranks(); }
    else if (b.dataset.unit) {
      try { await Store.updateProfile({ unit: b.dataset.unit }); profile().unit = b.dataset.unit; render(); }
      catch (e) { toast(e.message); }
    }
  });

  async function reload() {
    data = await Store.load();
    indexExercises();
    if (!sheet.open && me && profile()) render();
  }

  async function start() {
    try {
      const id = await Store.session();
      if (!id) return Store.demo ? joinScreen() : authScreen();
      data = await Store.load();
      indexExercises();
      const player = data.profiles.find(p => p.id === id);
      if (!player) return joinScreen();
      body = await Store.getBody();
      if (!body?.height_cm) return joinScreen(player);
      me = id; render();
    } catch (e) {
      app.innerHTML = `<div class="auth"><h1>Can't connect</h1><p class="muted">${esc(e.message)}</p><button class="primary" onclick="location.reload()">Try again</button></div>`;
    }
  }

  const resync = () => { if (me && !document.hidden && !sheet.open) reload().catch(() => {}); };
  addEventListener('online', resync);
  document.addEventListener('visibilitychange', resync);
  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});

  let recovering = false;
  Store.onRecovery?.(() => { recovering = true; me = null; sheet.close(); authScreen('new'); });
  start().then(() => { if (recovering) { me = null; authScreen('new'); } });
})();
