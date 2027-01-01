import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-600.css'
import {AlignLeft,ArrowRight,BookOpen,Check,ChevronDown,ChevronRight,CircleAlert,Copy,CornerDownLeft,Database,KeyRound,LoaderCircle,Moon,Pencil,Play,Square,SquareTerminal,Sun,Table2,X} from 'lucide-react'
import Editor from './Editor'
import Visual,{type Preview} from './Visual'
import {Guide,Results,EditData} from './Dialogs'
import {examples} from './examples'
import {rowCount,type Run,type Grid,type Table,type Edit} from './engine'
import './styles.css'

type Dialog={kind:'guide'}|{kind:'data',name:string}|{kind:'result',title:string,data:Grid,final?:boolean}
type Request={sql?:string,edits?:Edit[],reset?:boolean}
function App(){
  const [dark,setDark]=useState(()=>localStorage.getItem('queryflow-theme')==='dark')
  const [sql,setSQL]=useState(examples[0][1]), [last,setLast]=useState('')
  const [run,setRun]=useState<Run>(),[tables,setTables]=useState<Table[]>([])
  const [index,setIndex]=useState(0),[playing,play]=useState(false)
  const [expanded,setExpanded]=useState<string[]>([])
  const [menu,setMenu]=useState(false),[modal,open]=useState<Dialog>()
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[editError,setEditError]=useState('')
  const [copied,setCopied]=useState(false),[notice,notify]=useState('')
  const worker=useRef<Worker|null>(null), menuEl=useRef<HTMLDivElement>(null)
  const timer=useRef(0)
  const dirty=last!==sql
  function cancel(){
    worker.current?.terminate()
    worker.current=null
    setBusy(false)
    window.clearTimeout(timer.current)
  }
  function send(req:Request,position=0){
    if(worker.current===null)worker.current=new Worker(new URL('./db.worker.ts',import.meta.url),{type:'module'})
    setBusy(true);play(false);setError('');setEditError('');setMenu(false)
    const editing=!!(req.edits||req.reset)
    function fail(message:string){
      setBusy(false);window.clearTimeout(timer.current)
      if(editing)setEditError(message)
      else{setError(message);setRun(undefined)}
    }
    timer.current=window.setTimeout(()=>{cancel();fail('Execution exceeded 30 seconds. Try a smaller input or add a LIMIT.')},30000)
    worker.current.onmessage=({data}:{data:{run?:Run,tables:Table[],error?:string,storageError?:boolean}})=>{
      window.clearTimeout(timer.current)
      if(data.tables)setTables(data.tables)
      if(data.error){fail(data.error);return}
      setBusy(false)
      if(data.storageError)notify('Browser storage unavailable. Changes may be lost on refresh.')
      if(editing){
        open(undefined)
        if(req.reset){setSQL(examples[0][1]);setExpanded([])}
        else if(run?.readOnly&&!dirty){send({sql},index);return}
        else{setRun(undefined);notify('Data saved. Run the query to see the new results.')}
      }
      if(data.run){setRun(data.run);setLast(req.sql!);setIndex(data.run.steps[0].op==='BEFORE'?1:Math.min(position,data.run.steps.length-1))}
    }
    worker.current.onerror=e=>{fail(e.message||'Could not start the SQLite engine.');cancel()}
    worker.current.postMessage(req)
  }
  useEffect(()=>{send({sql},1);return cancel},[])
  useEffect(()=>{document.documentElement.classList.toggle('dark',dark);localStorage.setItem('queryflow-theme',dark?'dark':'light')},[dark])
  useEffect(()=>{
    const outside=(e:PointerEvent)=>{if(!menuEl.current?.contains(e.target as Node))setMenu(false)}
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(false)}
    window.addEventListener('pointerdown',outside)
    window.addEventListener('keydown',key)
    return ()=>{window.removeEventListener('pointerdown',outside);window.removeEventListener('keydown',key)}
  },[])
  useEffect(()=>{if(modal)play(false)},[modal])
  useEffect(()=>{const t=setTimeout(()=>notify(''),4500);return ()=>clearTimeout(t)},[notice])
  const execute=()=>{if(!busy)send({sql})}
  const edit=(name=tables[0]?.name)=>{setEditError('');open({kind:'data',name})}
  const preview:Preview=(title,data,final)=>open({kind:'result',title,data:final?run!.steps.at(-1)!.data:data,final})
  const change=(s:string)=>{setSQL(s);play(false)}
  return <>
    <header><div className="nav">
      <div className="brand"><img src="./mark.svg" alt=""/>QueryFlow</div><span className="subtitle">SQL Visualizer</span>
      <div className="navright"><span className="online"><i/>SQLite</span>
        <button className="guidebtn" onClick={()=>open({kind:'guide'})}><BookOpen size={17}/>Guide</button>
        <button className="icon theme" onClick={()=>setDark(!dark)} title={dark?'Light mode':'Dark mode'} aria-label="Toggle color theme">{dark?<Sun/>:<Moon/>}</button>
      </div>
    </div></header>
    <main>
      <aside>
        <section className="panel query">
          <div className="bar"><h2><SquareTerminal/>SQL Editor</h2>
            <div className="menu" ref={menuEl}>
              <button className="secondary" onClick={()=>setMenu(!menu)} aria-expanded={menu}>Examples <ChevronDown size={14}/></button>
              {menu&&<div className="dropdown">{examples.map(([name,q])=><button key={name} onClick={()=>{setSQL(q);send({sql:q},1)}}>{name}{sql===q&&<Check size={15}/>}</button>)}</div>}
            </div>
          </div>
          <Editor value={sql} onChange={change} step={!dirty?run?.steps[index]:undefined} tables={tables} run={execute}/>
          <div className="actions">
            <button className="format" title="Format SQL" onClick={async()=>{
              try{const {format}=await import('sql-formatter');change(format(sql,{language:'sqlite',keywordCase:'upper',tabWidth:2}))}
              catch{notify('Could not format this statement. Check the SQL syntax.')}
            }}><AlignLeft size={17}/>Format</button>
            <button className="icon copy" onClick={async()=>{try{await navigator.clipboard.writeText(sql);setCopied(true);setTimeout(()=>setCopied(false),1600)}catch{notify('Clipboard unavailable. Select and copy the query manually.')}}} title="Copy SQL" aria-label="Copy SQL">{copied?<Check/>:<Copy/>}</button>
            <button className="primary run" onClick={busy?cancel:execute} disabled={!sql.trim()&&!busy}>
              {busy?<><Square fill="currentColor" size={12}/>Stop</>:<><Play size={14} fill="currentColor"/>Run query<kbd>{navigator.platform.includes('Mac')?'⌘':'Ctrl'} <CornerDownLeft size={12}/></kbd></>}
            </button>
          </div>
        </section>
        <section className="panel database">
          <div className="bar"><h2><Database/>Database</h2><button className="edit" disabled={busy} onClick={()=>edit()}><Pencil size={14}/>Edit data</button></div>
          <div className="schema">
            {tables.map(t=>{
              const isOpen=expanded.includes(t.name)
              return <div className="tableitem" key={t.name}>
                <button className="tablerow" aria-expanded={isOpen} onClick={()=>setExpanded(isOpen?expanded.filter(name=>name!==t.name):[...expanded,t.name])}>
                  <ChevronRight className={isOpen?'rotated':''} size={15}/><Table2 size={16}/><strong>{t.name}</strong><span>{rowCount(t.count)}</span>
                </button>
                {isOpen&&<div className="fields">{t.cols.map((c,i)=><div key={i}>{t.primary[i]&&<KeyRound size={12}/>}{c}<span>{t.types[i]}</span></div>)}<button disabled={busy} onClick={()=>edit(t.name)}>View & edit rows <ArrowRight size={13}/></button></div>}
              </div>
            })}
            {!tables.length&&!busy&&<p className="hint">No tables. Create one using SQL or reset the data.</p>}
          </div>
        </section>
      </aside>
      <div className="workspace">
        {dirty&&run&&<div className="stale">Showing the previous run. <button onClick={execute} disabled={busy}>Run updated query <ArrowRight size={14}/></button></div>}
        {run?<Visual run={run} index={index} go={setIndex} playing={playing} play={play} preview={preview}/>:<section className="panel placeholder">
          {error?<><CircleAlert className="error"/><h2>Query error</h2><code>{error}</code><p>Check the statement and available columns, then run it again.</p></>:busy?<><LoaderCircle className="spin"/>Running SQLite…</>:<><SquareTerminal/><h2>Ready to visualize</h2><p>Run your query to see the execution steps.</p></>}
        </section>}
      </div>
    </main>
    {modal?.kind==='guide'&&<Guide close={()=>open(undefined)}/>}
    {modal?.kind==='result'&&<Results close={()=>open(undefined)} title={modal.title} grid={modal.data} plan={modal.final?run?.plan:undefined} time={modal.final?run?.elapsed:undefined}/>}
    {modal?.kind==='data'&&<EditData close={()=>{if(!busy)open(undefined)}} save={edits=>send({edits})} reset={()=>send({reset:true,sql:examples[0][1]},1)} tables={tables} initial={modal.name} busy={busy} error={editError}/>}
    {notice&&<button className="toast" onClick={()=>notify('')}>{notice}<X size={14}/></button>}
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
