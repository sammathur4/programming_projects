import { useEffect, useState } from 'react';
import { get, post, patch, del, useApp } from '../store';
import { Banner, Button, Empty, Field, Input, Panel, Pill, ProgressBar, Select, Skeleton, Stat, StatGrid } from '../../ui';
import { getPageCache, setPageCache } from '../../pageCache';
import '../mission.css';

const MEALS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
const n = (v) => Math.round(Number(v) || 0);

function MacroRow({ label, value, goal, unit = 'g' }) {
  const pct = goal ? Math.min(100, (Number(value || 0) / goal) * 100) : 0;
  return (
    <div className="m-stack-sm">
      <div className="m-row m-row--between"><span className="ui-dim">{label}</span><strong className="m-item__title">{n(value)}{unit}{goal ? ` / ${n(goal)}${unit}` : ''}</strong></div>
      <ProgressBar value={pct} label={`${label} progress`} tone={pct > 100 ? 'warn' : 'ok'} />
    </div>
  );
}

export default function Food() {
  const { date, setDate } = useApp();
  const [diary, setDiary] = useState(null);
  const [q, setQ] = useState('');
  const [foods, setFoods] = useState([]);
  const [meal, setMeal] = useState('Breakfast');
  const [qty, setQty] = useState(1);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const [targets, setTargets] = useState({ calorie_goal: '', protein_goal: '', carbs_goal: '', fat_goal: '' });
  const [showTargets, setShowTargets] = useState(false);
  const [custom, setCustom] = useState({ name: '', serving: '1 serving', kcal: '', protein: '', carbs: '', fat: '' });
  const [showCustom, setShowCustom] = useState(false);
  const [recent, setRecent] = useState(() => { try { return JSON.parse(localStorage.getItem('food_recent_v1') || '[]'); } catch { return []; } });
  const [weekCal, setWeekCal] = useState([]);

  const load = async (dte = date) => {
    const d = await get(`/mission-api/diary/?date=${dte}`).catch(() => null);
    setDiary(d);
    if (d?.targets) setTargets({ calorie_goal: d.targets.calorie_goal ?? '', protein_goal: d.targets.protein_goal ?? '', carbs_goal: d.targets.carbs_goal ?? '', fat_goal: d.targets.fat_goal ?? '' });
    setPageCache(`m-food-${dte}`, { diary: d });
  };
  const search = async (term = q) => { const r = await get(`/mission-api/food/?q=${encodeURIComponent(term)}&limit=30`).catch(() => []); setFoods(r.results || r || []); };
  useEffect(() => {
    const c = getPageCache(`m-food-${date}`);
    if (c) { setDiary(c.diary); if (c.diary?.targets) setTargets({ calorie_goal: c.diary.targets.calorie_goal ?? '', protein_goal: c.diary.targets.protein_goal ?? '', carbs_goal: c.diary.targets.carbs_goal ?? '', fat_goal: c.diary.targets.fat_goal ?? '' }); setLoading(false); }
    else setLoading(true);
    load(date).finally(() => setLoading(false));
    // 7-day calorie trend
    const days = [];
    for (let i = 6; i >= 0; i--) { const d = new Date(date); d.setDate(d.getDate() - i); days.push(d.toISOString().slice(0, 10)); }
    Promise.all(days.map((d) => get(`/mission-api/diary/?date=${d}`).catch(() => null))).then((rs) => setWeekCal(days.map((d, i) => ({ date: d, kcal: rs[i]?.totals?.kcal ?? 0 }))));
  }, [date]);
  useEffect(() => { search(q); }, [q]);

  const add = async (foodId) => {
    const f = foods.find((x) => x.id === foodId);
    if (f) {
      const next = [f, ...recent.filter((r) => r.id !== foodId)].slice(0, 8);
      setRecent(next); localStorage.setItem('food_recent_v1', JSON.stringify(next));
    }
    await post('/mission-api/diary/', { date, meal, food_id: foodId, quantity: qty }); setMsg('Added to diary'); load();
  };
  const addRecent = async (f) => {
    await post('/mission-api/diary/', { date, meal, food_id: f.id, quantity: qty }); setMsg('Added to diary'); load();
  };
  const copyYesterday = async () => {
    const yd = new Date(date); yd.setDate(yd.getDate() - 1);
    const ystr = `${yd.getFullYear()}-${String(yd.getMonth() + 1).padStart(2, '0')}-${String(yd.getDate()).padStart(2, '0')}`;
    const d = await get(`/mission-api/diary/?date=${ystr}`).catch(() => null);
    const entries = (d?.meals || []).flatMap((m) => m.entries || []);
    if (!entries.length) { setMsg('No entries yesterday'); return; }
    for (const e of entries) await post('/mission-api/diary/', { date, meal: e.meal, food_id: e.food, quantity: e.quantity }).catch(() => {});
    setMsg(`Copied ${entries.length} items from yesterday`); load();
  };
  const remove = async (id) => { await del(`/mission-api/diary/${id}/`); load(); };
  const updateQty = async (entry, quantity) => { if (!quantity || Number(quantity) <= 0) return; await patch(`/mission-api/diary/${entry.id}/`, { quantity: Number(quantity) }); load(); };
  const saveTargets = async () => {
    const payload = {};
    for (const [k, v] of Object.entries(targets)) if (v !== '' && v != null) payload[k] = Number(v);
    await patch('/mission-api/nutrition-targets/', payload);
    setMsg('Calorie/macro targets updated'); setShowTargets(false); load();
  };
  const addCustomFood = async () => {
    if (!custom.name.trim()) return;
    const payload = { name: custom.name.trim(), serving: custom.serving || '1 serving', kcal: Number(custom.kcal || 0), protein_g: Number(custom.protein || 0), carbs_g: Number(custom.carbs || 0), fat_g: Number(custom.fat || 0) };
    const created = await post('/mission-api/food/', payload);
    setCustom({ name: '', serving: '1 serving', kcal: '', protein: '', carbs: '', fat: '' }); setShowCustom(false);
    setMsg('Custom food created'); await search(custom.name); load();
    if (created?.id) await add(created.id);
  };

  const totals = diary?.totals || {};
  const t = diary?.targets || {};
  const rem = diary?.remaining_kcal;
  const eaten = n(totals.kcal || 0);
  const goal = Number(t.calorie_goal || 0);
  const meals = MEALS.map((m) => ({ meal: m, ...(diary?.meals?.find((x) => x.meal === m) || { kcal: 0, entries: [] }) }));

  return (
    <div className="m-page">
      <header className="m-head">
        <div className="m-head__titles"><span className="m-head__eyebrow">Mission 2026</span><h2 className="m-head__title">Food</h2></div>
        <div className="m-head__side">
          <Input type="date" aria-label="Date" value={date} onChange={(e) => setDate(e.target.value)} className="m-date" />
          <Button size="sm" onClick={copyYesterday}>Copy yesterday</Button>
          <Button size="sm" onClick={() => setShowTargets((v) => !v)}>{showTargets ? 'Close targets' : 'Edit calories'}</Button>
        </div>
      </header>
      <StatGrid>
        <Stat label="Eaten" value={`${eaten} kcal`} tone="accent" />
        <Stat label="Goal" value={goal ? `${n(goal)} kcal` : '-'} />
        <Stat label="Remaining" value={rem != null ? `${n(rem)} kcal` : '-'} tone={rem != null && rem < 0 ? 'warn' : undefined} />
        <Stat label="Protein" value={`${n(totals.protein_g)} g`} />
      </StatGrid>
      {msg && <Banner tone="ok" onDismiss={() => setMsg('')}>{msg}</Banner>}
      {weekCal.length > 0 && (
        <Panel title="7-day calories" subtitle="Daily intake trend">
          <div className="ui-row" style={{ gap: 4, alignItems: 'flex-end', height: 60 }}>
            {weekCal.map((d) => {
              const max = Math.max(1, ...weekCal.map((x) => Number(x.kcal) || 0));
              const h = Math.round(((Number(d.kcal) || 0) / max) * 52);
              return <div key={d.date} title={`${d.date}: ${d.kcal} kcal`} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 2 }}>
                <div style={{ width: '100%', height: h, background: 'var(--accent)', borderRadius: 4, minHeight: 2 }} />
                <span className="ui-dim" style={{ fontSize: 9 }}>{d.date.slice(5)}</span>
              </div>;
            })}
          </div>
        </Panel>
      )}

      {showTargets && (
        <Panel title="Calorie & macro targets" subtitle="This updates your daily nutrition goals">
          <div className="m-form-grid">
            <Field label="Calorie goal (kcal)" htmlFor="tg-cal"><Input id="tg-cal" type="number" value={targets.calorie_goal} onChange={(e) => setTargets((s) => ({ ...s, calorie_goal: e.target.value }))} /></Field>
            <Field label="Protein goal (g)" htmlFor="tg-p"><Input id="tg-p" type="number" value={targets.protein_goal} onChange={(e) => setTargets((s) => ({ ...s, protein_goal: e.target.value }))} /></Field>
            <Field label="Carbs goal (g)" htmlFor="tg-c"><Input id="tg-c" type="number" value={targets.carbs_goal} onChange={(e) => setTargets((s) => ({ ...s, carbs_goal: e.target.value }))} /></Field>
            <Field label="Fat goal (g)" htmlFor="tg-f"><Input id="tg-f" type="number" value={targets.fat_goal} onChange={(e) => setTargets((s) => ({ ...s, fat_goal: e.target.value }))} /></Field>
          </div>
          <div className="m-actions"><Button variant="primary" onClick={saveTargets}>Save targets</Button></div>
        </Panel>
      )}

      {loading ? <Skeleton count={4} /> : (
        <div className="ui-split">
          <Panel title="Diary" subtitle={`${date} · ${eaten}${goal ? ` / ${n(goal)}` : ''} kcal`}>
            <div className="ui-stack" style={{ gap: 10 }}>
              <MacroRow label="Calories" value={totals.kcal} goal={t.calorie_goal} unit=" kcal" />
              <MacroRow label="Protein" value={totals.protein_g} goal={t.protein_goal} />
              <MacroRow label="Carbs" value={totals.carbs_g} goal={t.carbs_goal} />
              <MacroRow label="Fat" value={totals.fat_g} goal={t.fat_goal} />
            </div>
            <div className="ui-stack" style={{ marginTop: 12 }}>
              {meals.map(({ meal: m, kcal, entries }) => (
                <section className="m-meal" key={m}>
                  <div className="m-row m-row--between"><strong className="m-item__title">{m}</strong><span className="ui-dim">{n(kcal)} kcal · {(entries || []).length} items</span></div>
                  {(entries || []).length ? <div className="m-list">{entries.map((e) => (
                    <div className="m-item" key={e.id}>
                      <div className="m-item__main">
                        <strong className="m-item__title">{e.food_name || e.name}</strong>
                        <span className="ui-dim">{n(e.kcal)} kcal · P{n(e.protein_g)} C{n(e.carbs_g)} F{n(e.fat_g)}</span>
                      </div>
                      <div className="m-actions">
                        <Input type="number" step="0.5" min="0.5" aria-label={`Quantity for ${e.food_name}`} defaultValue={e.quantity} className="m-select--sm" onBlur={(ev) => { if (String(e.quantity) !== ev.target.value) updateQty(e, ev.target.value); }} />
                        <Button size="sm" variant="danger" onClick={() => remove(e.id)}>Remove</Button>
                      </div>
                    </div>
                  ))}</div> : <p className="ui-dim">Nothing logged.</p>}
                </section>
              ))}
            </div>
          </Panel>

          <div className="ui-stack">
            <Panel title="Add food" subtitle="Search library and log to a meal">
              <div className="m-form-grid">
                <Field label="Meal" htmlFor="food-meal"><Select id="food-meal" value={meal} onChange={(e) => setMeal(e.target.value)}>{MEALS.map((m) => <option key={m}>{m}</option>)}</Select></Field>
                <Field label="Quantity" htmlFor="food-qty"><Input id="food-qty" type="number" step="0.5" min="0.5" value={qty} onChange={(e) => setQty(Number(e.target.value || 1))} /></Field>
              </div>
              {recent.length > 0 && (
                <div className="m-stack-sm">
                  <span className="ui-dim">Recent</span>
                  <div className="m-actions">{recent.map((f) => <Button key={f.id} size="sm" variant="ghost" onClick={() => addRecent(f)}>{f.name}</Button>)}</div>
                </div>
              )}
              <Field label="Search food" htmlFor="food-q"><Input id="food-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="paneer, rice, egg..." /></Field>
              <div className="m-list m-list--scroll">{foods.map((f) => (
                <div className="m-item" key={f.id}>
                  <div className="m-item__main">
                    <strong className="m-item__title">{f.name}</strong>
                    <span className="ui-dim">{f.serving || '1 serving'} · {n(f.kcal)} kcal · P{n(f.protein_g ?? f.protein)} C{n(f.carbs_g ?? f.carbs)} F{n(f.fat_g ?? f.fat)}</span>
                  </div>
                  <Button size="sm" variant="primary" onClick={() => add(f.id)}>Add</Button>
                </div>
              ))}{!foods.length && <Empty title="No foods found" hint="Try another search, or create a custom food below." />}</div>
            </Panel>

            <Panel title="Custom food" subtitle="Missing item? Add it once, log it now" actions={<Button size="sm" onClick={() => setShowCustom((v) => !v)}>{showCustom ? 'Close' : 'New'}</Button>}>
              {showCustom ? (
                <>
                  <div className="m-form-grid">
                    <Field label="Name" htmlFor="cf-name"><Input id="cf-name" value={custom.name} onChange={(e) => setCustom((s) => ({ ...s, name: e.target.value }))} /></Field>
                    <Field label="Serving" htmlFor="cf-serving"><Input id="cf-serving" value={custom.serving} onChange={(e) => setCustom((s) => ({ ...s, serving: e.target.value }))} /></Field>
                    <Field label="Calories" htmlFor="cf-kcal"><Input id="cf-kcal" type="number" value={custom.kcal} onChange={(e) => setCustom((s) => ({ ...s, kcal: e.target.value }))} /></Field>
                    <Field label="Protein (g)" htmlFor="cf-p"><Input id="cf-p" type="number" value={custom.protein} onChange={(e) => setCustom((s) => ({ ...s, protein: e.target.value }))} /></Field>
                    <Field label="Carbs (g)" htmlFor="cf-c"><Input id="cf-c" type="number" value={custom.carbs} onChange={(e) => setCustom((s) => ({ ...s, carbs: e.target.value }))} /></Field>
                    <Field label="Fat (g)" htmlFor="cf-f"><Input id="cf-f" type="number" value={custom.fat} onChange={(e) => setCustom((s) => ({ ...s, fat: e.target.value }))} /></Field>
                  </div>
                  <div className="m-actions"><Button variant="primary" onClick={addCustomFood} disabled={!custom.name.trim()}>Create & add</Button></div>
                </>
              ) : <p className="ui-dim">Create a custom food with calories/macros when the library is missing it.</p>}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
