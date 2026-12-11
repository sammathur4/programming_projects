import { BrowserRouter, Routes, Route, NavLink, useLocation } from 'react-router-dom';
import { Provider, useApp } from './store';
import Today from './pages/Today';
import Habits from './pages/Habits';
import Study from './pages/Study';
import Fitness from './pages/Fitness';
import Jaap from './pages/Jaap';
import Food from './pages/Food';
import Goals from './pages/Goals';
import Notes from './pages/Notes';
import Stats from './pages/Stats';
import Timeline from './pages/Timeline';
import Vision from './pages/Vision';
import Settings from './pages/Settings';

const NAV = [
  {group:'Direction', items:[['/','Today','☀️'],['/habits','Habits','✅'],['/study','Study','📚'],['/fitness','Fitness','💪'],['/jaap','Jaap','📿']]},
  {group:'Insight', items:[['/food','Food','🥗'],['/goals','Goals','🎯'],['/notes','Notes','📝'],['/stats','Stats','📊'],['/timeline','Timeline','🕒']]},
  {group:'System', items:[['/vision','Vision','🌄'],['/settings','Settings','⚙️']]},
];

function Shell(){
  const {pending, sync, loading, error, date} = useApp();
  const loc = useLocation();
  const title = NAV.flatMap(g=>g.items).find(i=>i[0]===loc.pathname)?.[1] || 'Mission 2026';
  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><div className="dot">M</div><div>Mission 2026</div></div>
      {NAV.map(g=> <div key={g.group}>
        <div className="nav-group">{g.group}</div>
        {g.items.map(([to,label,icon])=> <NavLink key={to} to={to} end={to==='/'} className={({isActive})=>`nav-item ${isActive?'active':''}`}><span>{icon}</span><span>{label}</span></NavLink>)}
      </div>)}
      <div style={{marginTop:16,padding:'0 10px'}}>
        <button className="btn sm" onClick={()=>sync()} style={{width:'100%'}}>Sync {pending?`(${pending})`:''}</button>
      </div>
    </aside>
    <div className="main">
      <header className="header">
        <h1>{title}</h1>
        <div className="row">
          {loading && <span className="muted" style={{fontSize:12}}>Loading…</span>}
          {error && <span style={{color:'var(--bad)',fontSize:12}}>{error}</span>}
          <span className="pill">{date}</span>
        </div>
      </header>
      <main className="content"><Routes>
        <Route path="/" element={<Today/>} />
        <Route path="/habits" element={<Habits/>} />
        <Route path="/study" element={<Study/>} />
        <Route path="/fitness" element={<Fitness/>} />
        <Route path="/jaap" element={<Jaap/>} />
        <Route path="/food" element={<Food/>} />
        <Route path="/goals" element={<Goals/>} />
        <Route path="/notes" element={<Notes/>} />
        <Route path="/stats" element={<Stats/>} />
        <Route path="/timeline" element={<Timeline/>} />
        <Route path="/vision" element={<Vision/>} />
        <Route path="/settings" element={<Settings/>} />
      </Routes></main>
    </div>
  </div>;
}

export default function App(){
  return <Provider><BrowserRouter><Shell/></BrowserRouter></Provider>;
}
