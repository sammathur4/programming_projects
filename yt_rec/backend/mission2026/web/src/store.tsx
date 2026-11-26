import React, {createContext, useContext, useEffect, useMemo, useState} from 'react';
import {get, post, patch, del, put, syncQueue, queueSize, getBase, setBase, clearBase} from './api';

type AnyObj = Record<string, any>;
type Ctx = {
  loading: boolean; error: string | null; base: string; pending: number;
  date: string; setDate: (d:string)=>void;
  overview: AnyObj|null; dashboard: AnyObj|null; stats: AnyObj|null; settings: AnyObj;
  habits: AnyObj[]; heatmap: AnyObj|null; jaap: AnyObj|null;
  refresh: ()=>Promise<void>; refreshAll: ()=>Promise<void>;
  saveSetting: (key:string,value:string)=>Promise<void>;
  setServer: (url:string)=>void; resetServer: ()=>void; sync: ()=>Promise<any>;
  action: (fn:()=>Promise<any>)=>Promise<any>;
};
const C = createContext<Ctx>(null as any);
export const useApp = () => useContext(C);
const todayStr = () => new Date().toISOString().slice(0,10);

export function Provider({children}:{children:React.ReactNode}) {
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState<string|null>(null);
  const [date,setDate]=useState(todayStr());
  const [overview,setOverview]=useState<AnyObj|null>(null);
  const [dashboard,setDashboard]=useState<AnyObj|null>(null);
  const [stats,setStats]=useState<AnyObj|null>(null);
  const [settings,setSettings]=useState<AnyObj>({});
  const [habits,setHabits]=useState<AnyObj[]>([]);
  const [heatmap,setHeatmap]=useState<AnyObj|null>(null);
  const [jaap,setJaap]=useState<AnyObj|null>(null);
  const [pending,setPending]=useState(queueSize());
  const [base,setBaseState]=useState(getBase());

  const refresh = async () => {
    setLoading(true); setError(null);
    try {
      const [ov, ds, st, hs, hm, jp, sg] = await Promise.all([
        get(`/mission-api/overview/?date=${date}`).catch(e=>{throw e}),
        get('/mission-api/dashboard/').catch(()=>null),
        get('/mission-api/stats/').catch(()=>null),
        get('/mission-api/habits/').catch(()=>[]),
        get('/mission-api/habits/heatmap/?days=120').catch(()=>null),
        get(`/mission-api/jaap/?date=${date}`).catch(()=>null),
        get('/mission-api/settings/').catch(()=>({settings:{}})),
      ]);
      setOverview(ov); setDashboard(ds); setStats(st); setHabits(Array.isArray(hs)?hs:(hs?.results||[]));
      setHeatmap(hm); setJaap(jp); setSettings(sg?.settings || sg || {});
    } catch(e:any){ setError(e.message||'Failed to load'); }
    finally { setLoading(false); setPending(queueSize()); }
  };
  const refreshAll = refresh;
  useEffect(()=>{ refresh(); },[date]);

  const action = async (fn:()=>Promise<any>) => { const r = await fn(); setPending(queueSize()); return r; };
  const saveSetting = async (key:string,value:string) => { await post('/mission-api/settings/', {key,value}); setSettings(s=>({...s,[key]:value})); };
  const setServer = (url:string) => { setBase(url); setBaseState(getBase()); refresh(); };
  const resetServer = () => { clearBase(); setBaseState(getBase()); refresh(); };
  const sync = async () => { const r = await syncQueue(); await refresh(); return r; };

  const value = useMemo(()=>({loading,error,base,pending,date,setDate,overview,dashboard,stats,settings,habits,heatmap,jaap,refresh,refreshAll,saveSetting,setServer,resetServer,sync,action}),[loading,error,base,pending,date,overview,dashboard,stats,settings,habits,heatmap,jaap]);
  return <C.Provider value={value}>{children}</C.Provider>;
}
export {get,post,patch,del,put};
