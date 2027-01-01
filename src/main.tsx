import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-600.css'
import {AlignLeft,ArrowRight,BookOpen,Check,ChevronDown,ChevronRight,CircleAlert,ClipboardPaste,Copy,CornerDownLeft,Database,KeyRound,LoaderCircle,LogOut,Moon,Pencil,Play,RotateCcw,Square,SquareTerminal,Sun,Table2,X} from 'lucide-react'
import Editor from './Editor'
import Visual,{type Preview} from './Visual'
import {Guide,Results,EditData,Modal} from './Dialogs'
import {PasteQuestion,PracticeData,QuestionBar,type Session} from './PracticeUI'
import {generatePractice} from './practice'
import type {Feedback} from './checker'
import {examples} from './examples'
import {rowCount,type Run,type Grid,type Table,type Edit} from './engine'
import './styles.css'
import './practice.css'

type Dialog={kind:'guide'|'question'|'restore'}|{kind:'data',name:string}|{kind:'result',title:string,data:Grid,final?:boolean}
type Request={sql?:string,edits?:Edit[],reset?:boolean,workspace?:'practice'|'current',question?:string,check?:{question:string,index:number,sql:string}}
type Drafts=Pick<Session,'id'|'index'|'drafts'> & {active:boolean}
const draftKey='queryflow-practice'
function savedDrafts():Drafts|undefined{
  try{return JSON.parse(localStorage.getItem(draftKey)??'null')??undefined}catch{return undefined}
}
function App(){
  const [dark,setDark]=useState(()=>localStorage.getItem('queryflow-theme')==='dark')
  const [sql,setSQL]=useState(examples[0][1]), [last,setLast]=useState('')
  const [run,setRun]=useState<Run>(),[tables,setTables]=useState<Table[]>([])
  const [index,setIndex]=useState(0),[playing,play]=useState(false)
  const [expanded,setExpanded]=useState<string[]>([])
  const [menu,setMenu]=useState(false),[modal,open]=useState<Dialog>()
  const [busy,setBusy]=useState(false),[error,setError]=useState(''),[editError,setEditError]=useState('')
  const [copied,setCopied]=useState(false),[notice,notify]=useState('')
  const [session,setSession]=useState<Session>()
  const [checking,setChecking]=useState(false),[feedback,setFeedback]=useState<Feedback>()
  const revision=useRef(0)
  const [initialDrafts]=useState(savedDrafts)
  const saved=useRef<Drafts|undefined>(initialDrafts)
  const original=useRef({sql:examples[0][1],last:'',index:0,run:undefined as Run|undefined})
  function storeDrafts(value:Drafts){
    saved.current=value
    try{localStorage.setItem(draftKey,JSON.stringify(value))}catch{notify('Could not save drafts on this device.')}
  }
  const worker=useRef<Worker|null>(null), menuEl=useRef<HTMLDivElement>(null)
  const timer=useRef(0)
  const dirty=last!==sql
  function cancel(){
    worker.current?.terminate()
    worker.current=null
    setChecking(false)
    setBusy(false)
    window.clearTimeout(timer.current)
  }
  function send(req:Request,position=0){
    const submitted=revision.current
    setChecking(!!req.check);setFeedback(undefined)
    if(worker.current===null)worker.current=new Worker(new URL('./db.worker.ts',import.meta.url),{type:'module'})
    setBusy(true);play(false);setError('');setEditError('');setMenu(false)
    const practice=req.workspace?req.workspace==='practice':!!session
    const editing=!!(req.edits||req.reset)
    function fail(message:string){
      setBusy(false);window.clearTimeout(timer.current)
      if(req.check){
        setChecking(false)
        if(submitted===revision.current)setFeedback({status:'ungraded',message,hints:[]})
      }
      else if(req.workspace==='practice'&&!modal){
        saved.current=undefined
        localStorage.removeItem(draftKey)
        notify(message)
        send({sql:examples[0][1]},1)
      }
      else if(editing||req.workspace==='practice')setEditError(message)
      else if(req.workspace)notify(message)
      else{setError(message);setRun(undefined)}
    }
    timer.current=window.setTimeout(()=>{cancel();fail('Execution exceeded 30 seconds. Try a smaller input or add a LIMIT.')},30000)
    worker.current.onmessage=({data}:{data:{run?:Run,tables:Table[],feedback?:Feedback,error?:string,storageError?:boolean,question?:string,id?:string}})=>{
      window.clearTimeout(timer.current)
      if(req.check){
        if(data.error){fail(data.error);return}
        setChecking(false);setBusy(false)
        if(submitted===revision.current)setFeedback(data.feedback)
        return
      }
      if(data.tables&&!req.workspace)setTables(data.tables)
      if(data.error){fail(data.error);return}
      setBusy(false)
      if(data.storageError)notify('Browser storage unavailable. Changes may be lost on refresh.')
      if(req.workspace){
        setTables(data.tables);setExpanded([]);open(undefined)
        if(practice){
          if(!session)original.current={sql,last,index,run}
          const sheet=generatePractice(data.question!)
          const previous=saved.current?.id===data.id?saved.current:undefined
          const drafts=previous?.drafts??Array(Math.max(1,sheet.tasks.length)).fill('')
          const current=previous?.index??0
          setSession({id:data.id!,question:data.question!,practice:sheet,index:current,drafts})
          setSQL(drafts[current]??'');setRun(undefined);setIndex(0)
        }else{
          if(saved.current)storeDrafts({...saved.current,active:false})
          setSession(undefined);setSQL(original.current.sql);setLast(original.current.last)
          setRun(original.current.run);setIndex(original.current.index)
        }
        return
      }
      if(editing){
        open(undefined)
        if(req.reset&&practice){
          setExpanded([]);setRun(undefined);setIndex(0);notify('Practice data restored. Your SQL drafts are unchanged.')
          return
        }
        if(req.reset){setSQL(examples[0][1]);setExpanded([])}
        else if(run?.readOnly&&!dirty){send({sql},index);return}
        else{setRun(undefined);notify('Data saved. Run the query to see the new results.')}
      }
      if(data.run){setRun(data.run);setLast(req.sql!);setIndex(data.run.steps[0].op==='BEFORE'?1:Math.min(position,data.run.steps.length-1))}
    }
    worker.current.onerror=e=>{fail(e.message||'Could not start the SQLite engine.');cancel()}
    worker.current.postMessage({...req,practice})
  }
  useEffect(()=>{send(saved.current?.active?{workspace:'practice'}:{sql},1);return cancel},[])
  useEffect(()=>{
    if(session)storeDrafts({id:session.id,drafts:session.drafts,index:session.index,active:true})
  },[session])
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
  const change=(s:string)=>{
    revision.current++
    setFeedback(undefined)
    setSQL(s);play(false)
    setSession(current=>{
      if(!current||current.drafts[current.index]===s)return current
      const drafts=current.drafts.slice()
      drafts[current.index]=s
      return {...current,drafts}
    })
  }
  function goToQuestion(i:number){
    if(!session||busy)return
    setFeedback(undefined)
    setSession({...session,index:i});setSQL(session.drafts[i]??'')
    setRun(undefined);setIndex(0);setError('');play(false)
  }
  return <>
    <header><div className="nav">
      <div className="brand"><img src="./mark.svg" alt=""/>QueryFlow</div><span className="subtitle">SQL Visualizer</span>
      <div className="navright">
        <button className="import-btn" disabled={busy} onClick={()=>{setEditError('');open({kind:'question'})}}><ClipboardPaste size={16}/>Paste question</button>
        <span className="online"><i/>SQLite</span>
        <button className="guidebtn" aria-label="Guide" onClick={()=>open({kind:'guide'})}><BookOpen size={17}/><span>Guide</span></button>
        <button className="icon theme" onClick={()=>setDark(!dark)} title={dark?'Light mode':'Dark mode'} aria-label="Toggle color theme">{dark?<Sun/>:<Moon/>}</button>
      </div>
    </div></header>
    <main>
      <aside>
        <section className="panel query">
          <div className="bar"><h2><SquareTerminal/>SQL Editor</h2>
            {session?<button className="secondary" disabled={busy} onClick={()=>send({workspace:'current'})}><LogOut size={14}/>Exit practice</button>:<div className="menu" ref={menuEl}>
              <button className="secondary" disabled={busy} onClick={()=>setMenu(!menu)} aria-expanded={menu}>Examples <ChevronDown size={14}/></button>
              {menu&&<div className="dropdown">{examples.map(([name,q])=><button key={name} onClick={()=>{setSQL(q);send({sql:q},1)}}>{name}{sql===q&&<Check size={15}/>}</button>)}</div>}
            </div>}
          </div>
          <Editor key={session?session.id+'-'+session.index:'current'} value={sql} onChange={change} step={!dirty?run?.steps[index]:undefined} tables={tables} run={execute}/>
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
        {session&&<QuestionBar session={session} go={goToQuestion} busy={busy} restore={()=>{setEditError('');open({kind:'restore'})}}
          feedback={feedback} checking={checking} check={sql.trim()?()=>send({check:{question:session.question,index:session.index,sql}}):undefined}/>}
        {dirty&&run&&<div className="stale">Showing the previous run. <button onClick={execute} disabled={busy}>Run updated query <ArrowRight size={14}/></button></div>}
        {run?<Visual run={run} index={index} go={setIndex} playing={playing} play={play} preview={preview}/>:session&&!error&&(!busy||checking)?<PracticeData session={session} tables={tables} edit={edit}/>:<section className="panel placeholder">
          {error?<><CircleAlert className="error"/><h2>Query error</h2><code>{error}</code><p>Check the statement and available columns, then run it again.</p></>:busy?<><LoaderCircle className="spin"/>Running SQLite…</>:<><SquareTerminal/><h2>Ready to visualize</h2><p>Run your query to see the execution steps.</p></>}
        </section>}
      </div>
    </main>
    {modal?.kind==='guide'&&<Guide close={()=>open(undefined)}/>}
    {modal?.kind==='question'&&<PasteQuestion close={()=>{if(!busy)open(undefined)}} busy={busy} error={editError} saved={!!saved.current} active={!!session}
      resume={()=>send({workspace:'practice'})} create={question=>send({workspace:'practice',question})}/>}
    {modal?.kind==='restore'&&<Modal title="Restore practice data?" icon={<RotateCcw/>} close={()=>open(undefined)}>
      <p className="hint">Rebuild the practice tables with their original sample rows. Any data changes in practice will be lost. Your SQL drafts and main database will stay intact.</p>
      {editError&&<p className="hint error">{editError}</p>}
      <div className="dialogfoot"><button className="secondary" onClick={()=>open(undefined)}>Cancel</button><button className="primary" disabled={busy} onClick={()=>send({reset:true})}>Restore practice data</button></div>
    </Modal>}
    {modal?.kind==='result'&&<Results close={()=>open(undefined)} title={modal.title} grid={modal.data} plan={modal.final?run?.plan:undefined} time={modal.final?run?.elapsed:undefined}/>}
    {modal?.kind==='data'&&<EditData practice={!!session} close={()=>{if(!busy)open(undefined)}} save={edits=>send({edits})} reset={()=>session?send({reset:true}):send({reset:true,sql:examples[0][1]},1)} tables={tables} initial={modal.name} busy={busy} error={editError}/>}
    {notice&&<button className="toast" onClick={()=>notify('')}>{notice}<X size={14}/></button>}
  </>
}
createRoot(document.getElementById('root')!).render(<App/>)
