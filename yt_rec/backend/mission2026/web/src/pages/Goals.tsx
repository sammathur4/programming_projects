import { useEffect, useState } from 'react';
import { get, post, patch, del } from '../store';

const blank = {objective:'',area:'',target:'',status:'active',start_date:'',target_date:'',progress_pct:0,notes:''};
export default function Goals(){
  const [items,setItems]=useState<any[]>([]); const [form,setForm]=useState<any>(blank); const [editing,setEditing]=useState<any>(null);
  const load=async()=>{ const r=await get('/mission-api/objectives/'); setItems(r.results||r||[]); };
  useEffect(()=>{ load(); },[]);
  const save=async()=>{ if(!form.objective) return; if(editing) await patch(`/mission-api/objectives/${editing.id}/`, form); else await post('/mission-api/objectives/', form); setForm(blank); setEditing(null); load(); };
  const act=async(id:number,a:string)=>{ await post(`/mission-api/objectives/${id}/${a}/`); load(); };
  const remove=async(id:number)=>{ if(confirm('Delete goal?')) { await del(`/mission-api/objectives/${id}/`); load(); } };
  const cp=async(id:number)=>{ const p=prompt('Progress %?'); if(p==null) return; await post(`/mission-api/objectives/${id}/checkpoint/`,{progress_pct:Number(p),note:'',date:new Date().toISOString().slice(0,10)}); load(); };
  return <div className="grid" style={{gap:16}}>
    <div className="card pad"><h3>{editing?'Edit goal':'Add goal'}</h3>
      <div className="two"><div className="field"><label>Objective</label><input value={form.objective} onChange={e=>setForm({...form,objective:e.target.value})} /></div><div className="field"><label>Area</label><input value={form.area} onChange={e=>setForm({...form,area:e.target.value})} /></div></div>
      <div className="two"><div className="field"><label>Target</label><input value={form.target} onChange={e=>setForm({...form,target:e.target.value})} /></div><div className="field"><label>Progress %</label><input type="number" value={form.progress_pct} onChange={e=>setForm({...form,progress_pct:Number(e.target.value)})} /></div></div>
      <div className="two"><div className="field"><label>Start</label><input type="date" value={form.start_date||''} onChange={e=>setForm({...form,start_date:e.target.value})} /></div><div className="field"><label>Target date</label><input type="date" value={form.target_date||''} onChange={e=>setForm({...form,target_date:e.target.value})} /></div></div>
      <div className="field"><label>Notes</label><textarea value={form.notes||''} onChange={e=>setForm({...form,notes:e.target.value})} /></div>
      <div className="row"><button className="btn primary" onClick={save}>{editing?'Update':'Add'}</button>{editing && <button className="btn" onClick={()=>{setEditing(null);setForm(blank);}}>Cancel</button>}</div>
    </div>
    <div className="grid" style={{gap:12}}>{items.map(g=> <div key={g.id} className="card pad">
      <div className="between"><div><div style={{fontWeight:700}}>{g.objective}</div><div className="muted" style={{fontSize:13}}>{g.area} · {g.status} · {g.progress_pct||0}%</div></div><span className="tag">{g.days_left!=null?`${g.days_left}d left`:'no target'}</span></div>
      <div className="progress" style={{margin:'12px 0'}}><span style={{width:`${Math.min(100,Number(g.progress_pct||0))}%`}}/></div>
      <div className="muted" style={{fontSize:13}}>{g.target}</div>
      <div className="row" style={{marginTop:12,flexWrap:'wrap'}}>
        <button className="btn sm" onClick={()=>cp(g.id)}>Checkpoint</button>
        <button className="btn sm" onClick={()=>{setEditing(g); setForm({objective:g.objective,area:g.area||'',target:g.target||'',status:g.status||'active',start_date:g.start_date||'',target_date:g.target_date||'',progress_pct:g.progress_pct||0,notes:g.notes||''});}}>Edit</button>
        {g.status!=='paused'?<button className="btn sm" onClick={()=>act(g.id,'pause')}>Pause</button>:<button className="btn sm" onClick={()=>act(g.id,'resume')}>Resume</button>}
        {g.status!=='done' && <button className="btn sm" onClick={()=>act(g.id,'complete')}>Complete</button>}
        <button className="btn sm" onClick={()=>act(g.id,'restart')}>Restart</button>
        <button className="btn sm danger" onClick={()=>remove(g.id)}>Delete</button>
      </div>
    </div>)}{!items.length && <div className="empty">No goals</div>}</div>
  </div>;
}
