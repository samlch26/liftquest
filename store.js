// Two interchangeable backends: Supabase (real, shared) and demo (this device only).
(function () {
  const read = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} };
  const cfg = window.CONFIG || {};

  function demo() {
    const KEY = 'lq-demo';
    const blank = () => ({ me: null, profiles: [], sets: [], custom: [] });
    let d = read(KEY, blank());
    const save = () => write(KEY, d);
    function seed() {
      const lifts = [['barbell-bench-press-medium-grip', 60], ['barbell-squat', 80], ['barbell-deadlift', 100], ['wide-grip-lat-pulldown', 50]];
      ['Alex (sample)', 'Sam (sample)', 'Jordan (sample)'].forEach((name, p) => {
        const id = 'sample' + p;
        d.profiles.push({ id, name, unit: 'kg' });
        for (let back = p; back < 24; back += 2 + p) {
          const t = new Date(); t.setDate(t.getDate() - back);
          const [ex, w] = lifts[(back + p) % lifts.length];
          for (let s = 0; s < 3 + ((back + p) % 3); s++)
            d.sets.push({ id: crypto.randomUUID(), user_id: id, exercise_id: ex, day: localDay(t), weight_kg: w + p * 5, reps: 8, rir: 2, seconds: null, km: null, created_at: t.toISOString() });
        }
      });
    }
    return {
      demo: true,
      async session() { return d.me; },
      async join(name) {
        d.me = 'me';
        d.profiles.push({ id: 'me', name, unit: 'kg' });
        seed(); save();
      },
      async load() { return structuredClone({ profiles: d.profiles, sets: d.sets, custom: d.custom }); },
      async addSet(s) { d.sets.push({ ...s, user_id: d.me }); save(); return true; },
      async deleteSet(id) { d.sets = d.sets.filter(s => s.id !== id); save(); },
      async addCustom(e) { d.custom.push({ ...e, user_id: d.me }); save(); },
      async updateProfile(p) { Object.assign(d.profiles.find(x => x.id === d.me), p); save(); },
      async getBody() { return d.body || null; },
      async setBody(b) { d.body = b; save(); },
      async signOut() { d = blank(); save(); },
      pending() { return 0; }
    };
  }

  function cloud() {
    const sb = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY);
    let uid = null;
    const must = ({ data, error }) => { if (error) throw error; return data; };
    const offline = e => !navigator.onLine || /fetch|network|load failed/i.test(e?.message || '');
    const boxKey = () => 'lq-outbox-' + uid;

    async function flush() {
      const box = read(boxKey(), []);
      for (const s of box) {
        const { error } = await sb.from('sets').insert(s);
        if (error && offline(error)) return;
        // Saved, already saved, or rejected for good: drop it from the queue.
        write(boxKey(), read(boxKey(), []).filter(x => x.id !== s.id));
      }
    }
    // The API returns at most 1000 rows per request, so page through.
    async function all(table, order) {
      let rows = [];
      for (let from = 0; ; from += 1000) {
        const page = must(await sb.from(table).select('*').order(order).range(from, from + 999));
        rows = rows.concat(page);
        if (page.length < 1000) return rows;
      }
    }
    return {
      demo: false,
      onRecovery(fn) { sb.auth.onAuthStateChange(ev => { if (ev === 'PASSWORD_RECOVERY') setTimeout(fn); }); },
      async session() { uid = must(await sb.auth.getSession()).session?.user.id ?? null; return uid; },
      async signUp(email, password) {
        const d = must(await sb.auth.signUp({ email, password }));
        if (!d.session) throw new Error('Check your email to confirm the account, then log in.');
        uid = d.user.id;
      },
      async signIn(email, password) { uid = must(await sb.auth.signInWithPassword({ email, password })).user.id; },
      async resetPassword(email) { must(await sb.auth.resetPasswordForEmail(email, { redirectTo: location.origin + location.pathname })); },
      async setPassword(password) { must(await sb.auth.updateUser({ password })); },
      async join(name, code) { must(await sb.rpc('join_crew', { code, display_name: name })); },
      async load() {
        const cache = 'lq-cache-' + uid;
        try {
          await flush();
          const data = {
            profiles: must(await sb.from('profiles').select('*')),
            sets: await all('sets', 'id'),
            custom: await all('custom_exercises', 'id')
          };
          const waiting = read(boxKey(), []).map(s => ({ ...s, user_id: uid }));
          data.sets = data.sets.concat(waiting);
          write(cache, data);
          return data;
        } catch (e) {
          const old = read(cache, null);
          if (old && offline(e)) return old;
          throw e;
        }
      },
      // Returns false when there is no signal; the set is queued and sent later.
      async addSet(s) {
        const { error } = await sb.from('sets').insert(s);
        if (!error) return true;
        if (!offline(error)) throw error;
        write(boxKey(), [...read(boxKey(), []), s]);
        return false;
      },
      async deleteSet(id) {
        const box = read(boxKey(), []);
        if (box.some(s => s.id === id)) return write(boxKey(), box.filter(s => s.id !== id));
        must(await sb.from('sets').delete().eq('id', id));
      },
      async addCustom(e) { must(await sb.from('custom_exercises').insert(e)); },
      async updateProfile(p) { must(await sb.from('profiles').update(p).eq('id', uid)); },
      async getBody() {
        const cache = 'lq-body-' + uid;
        try {
          const b = must(await sb.from('body').select('weight_kg,height_cm,standard').maybeSingle());
          write(cache, b);
          return b;
        } catch (e) {
          if (offline(e) && read(cache, null)) return read(cache, null);
          throw e;
        }
      },
      async setBody(b) { must(await sb.from('body').upsert({ user_id: uid, ...b })); },
      async signOut() { await sb.auth.signOut(); uid = null; },
      pending() { return read(boxKey(), []).length; },
      flush
    };
  }

  function localDay(t = new Date()) {
    return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
  }
  window.localDay = localDay;
  window.Store = cfg.SUPABASE_URL && cfg.SUPABASE_ANON_KEY ? cloud() : demo();
})();
