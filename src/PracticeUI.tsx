import {useState} from 'react'
import {ArrowLeft,ArrowRight,BookOpenText,ChevronLeft,ChevronRight,CircleCheck,CircleHelp,ClipboardPaste,Database,FileText,KeyRound,Lightbulb,Link2,ListChecks,LockKeyhole,Pencil,RotateCcw,Table2} from 'lucide-react'
import type {Feedback} from './checker'
import {bankExample} from './bankExample'
import {generatePractice,type Practice,type Relation} from './practice'
import {Modal} from './Dialogs'
import {rowCount,type Table,type Grid} from './engine'
import {Cell} from './Visual'

export type Session = {
  id:string
  question:string
  practice:Practice
  index:number
  drafts:string[]
}

type TableView = {name:string,fields:(Omit<Relation['fields'][number],'type'> & {type:string})[],rows:Grid['rows'],count?:number}
function TableBrowser({relations,edit}:{relations:TableView[],edit?:(name:string)=>void}){
  const [selected,choose]=useState('')
  const current=relations.find(r=>r.name===selected)??relations[0]
  if(!current)return <p className="hint">There are no tables left. Restore the generated rows to start again.</p>
  const links=current.fields.filter(f=>f.reference)
  return <div className="relation-browser">
    <div className="relation-tabs" aria-label="Tables">
      {relations.map(t=><button key={t.name} aria-pressed={t===current} onClick={()=>choose(t.name)}>
        <Table2 size={15}/>{t.name}<span>{t.count??t.rows.length}</span>
      </button>)}
    </div>
    <div className="gridwrap">
      <table><thead><tr>{current.fields.map(f=><th key={f.name}>
        <div>{f.primary&&<KeyRound size={13} aria-label="Primary key"/>}{f.reference&&<Link2 size={14} aria-label="Foreign key"/>}{f.name}</div>
        <small>{f.type}</small>
      </th>)}</tr></thead>
      <tbody>{current.rows.map((row,i)=><tr key={i}>{row.map((v,j)=><td key={j}><Cell value={v}/></td>)}</tr>)}</tbody></table>
      {!current.rows.length&&<div className="empty">No rows</div>}
      {(current.count??0)>current.rows.length&&<div className="hint">Showing the first {current.rows.length} rows</div>}
    </div>
    <div className="key-info">
      {current.fields.filter(f=>f.primary).map(f=><span key={f.name}><KeyRound size={13}/>{f.name} · Primary key</span>)}
      {links.map(f=><span key={f.name}><Link2 size={14}/>{f.name} → {f.reference!.table}.{f.reference!.key}</span>)}
      {edit&&<button className="edit" onClick={()=>edit(current.name)}><Pencil size={14}/>Edit rows</button>}
    </div>
  </div>
}

export function PasteQuestion({saved,active,close,create,resume,busy,error}:{
  saved:boolean,active:boolean,close:()=>void,create:(question:string)=>void,resume:()=>void,busy:boolean,error:string
}){
  const [text,setText]=useState('')
  const [practice,setPractice]=useState<Practice>()
  const [warning,warn]=useState('')
  const preview=()=>{
    try{
      setPractice(generatePractice(text))
      warn('')
    }catch(e){warn((e as Error).message)}
  }
  const total=practice?.relations.reduce((n,t)=>n+t.rows.length,0)
  return <Modal close={close} title={practice?'Review practice data':'Paste question'} icon={practice?<Database/>:<ClipboardPaste/>}>
    <div className="import-body">
      {!practice?<><p>Paste a SQL exercise with its table definitions. QueryFlow will create linked sample rows so you can write the queries yourself.</p>
        <div className="input-title"><label htmlFor="question">Schema and questions</label><button className="edit" onClick={()=>{setText(bankExample);warn('')}}>Try bank example</button></div>
        <textarea id="question" rows={11} maxLength={30000} spellCheck={false}
          placeholder={'STUDENT(Student_id, Name, Age)\nENROLLMENT(Student_id, Course_id)\nCOURSE(Course_id, Title)\n\n1. Find all students enrolled in two courses.'}
          value={text} onChange={e=>{setText(e.target.value);warn('')}}/>
        <div className="private-note"><LockKeyhole size={14}/>Your question and sample data stay in this browser.</div>
      </>:<>
        <div className="import-summary"><b>{practice.relations.length} table{practice.relations.length===1?'':'s'}</b> · {rowCount(total!)} · {practice.tasks.length} question{practice.tasks.length===1?'':'s'}</div>
        <p>Check the inferred types and keys. You can edit the sample rows after loading.</p>
        {practice.notes.map(note=><p key={note} className="assumption">{note}</p>)}
        <TableBrowser relations={practice.relations}/>
        {saved&&<p className="replacement">Starting over replaces your previous practice tables and SQL drafts. Your main database stays separate.</p>}
      </>}
      {(warning||error)&&<p className="error" role="alert">{warning||error}</p>}
    </div>
    <div className="dialogfoot">
      {practice?<><button className="reset" onClick={()=>setPractice(undefined)} disabled={busy}><ArrowLeft size={15}/>Back</button>
        <button className="primary" onClick={()=>create(text)} disabled={busy}><Database size={15}/>{busy?'Creating…':saved?'Replace practice database':'Create practice database'}</button></>
        :<>{saved&&!active&&<button className="reset" disabled={busy} onClick={resume}><BookOpenText size={16}/>Resume practice</button>}
          <button className="primary" onClick={preview} disabled={busy||!text.trim()}>Preview tables<ArrowRight size={15}/></button></>}
    </div>
  </Modal>
}

type CheckProps={busy:boolean,checking:boolean,feedback?:Feedback,check?():void}
function AnswerCheck({busy,checking,feedback,check}:CheckProps){
  const [shown,reveal]=useState(0)
  return <div className="answer-check">
    <div className="check-row">
      <button className="secondary check-answer" disabled={busy||!check} onClick={()=>{reveal(0);check?.()}}>
        <ListChecks size={17}/>{checking?'Checking…':'Check answer'}
      </button>
      <span role="status" className={'check-status '+(feedback?.status??'')}>
        {feedback?.status==='pass'?<CircleCheck size={16}/>:feedback&&<CircleHelp size={16}/>}
        {feedback?.message??'Tests on fresh copies. Your rows stay unchanged.'}
      </span>
      {feedback&&shown<feedback.hints.length&&<button className="edit reveal-hint" onClick={()=>reveal(shown+1)}>
        <Lightbulb size={15}/>{shown?'Next hint':'Show hint'}
      </button>}
    </div>
    <div aria-live="polite">
      {feedback?.hints.slice(0,shown).map((hint,i)=><div className="check-hint" key={hint}><strong>Hint {i+1}</strong>{hint}</div>)}
    </div>
  </div>
}

export function QuestionBar({session,go,restore,...props}:CheckProps & {session:Session,go:(i:number)=>void,restore:()=>void}){
  const {busy}=props
  const [full,show]=useState(false)
  const {practice:{tasks},question,index}=session
  return <section className="panel task">
    <div className="task-head">
      <h3><BookOpenText size={18}/>{tasks.length?'Question '+(index+1)+' of '+tasks.length:'Practice database'}</h3>
      {tasks.length>1&&<div className="task-buttons">
        <button className="icon" aria-label="Previous question" disabled={busy||index===0} onClick={()=>go(index-1)}><ChevronLeft/></button>
        <button className="icon" aria-label="Next question" disabled={busy||index===tasks.length-1} onClick={()=>go(index+1)}><ChevronRight/></button>
      </div>}
      <button className="edit" onClick={()=>show(true)}><FileText size={14}/>Full question</button>
      <button className="reset" disabled={busy} onClick={restore}><RotateCcw size={14}/>Restore rows</button>
    </div>
    {tasks[index]&&<><p>{tasks[index]}</p><AnswerCheck {...props}/></>}
    {full&&<Modal title="Full question" icon={<FileText/>} close={()=>show(false)}><div className="guide">
      <div className="original-question">{question}</div>
      {session.practice.notes.map(note=><p className="assumption" key={note}>{note}</p>)}
    </div></Modal>}
  </section>
}

export function PracticeData({session,tables,edit}:{session:Session,tables:Table[],edit:(name:string)=>void}){
  const current:TableView[]=tables.map(t=>{
    const columns=session.practice.relations.find(r=>r.name===t.name)?.fields
    return {name:t.name,rows:t.rows,count:t.count,fields:t.cols.map((name,i)=>({
      name,type:t.types[i],primary:t.primary[i],reference:columns?.find(f=>f.name===name)?.reference
    }))}
  })
  return <section className="panel practice-data">
    <div className="bar"><h2><Database/>Practice data</h2><span className="practice-count">{tables.length} table{tables.length===1?'':'s'} · {rowCount(tables.reduce((sum,t)=>sum+t.count,0))}</span></div>
    <p>Explore the tables below, then write your SQL and press <strong>Run query</strong>.</p>
    {session.practice.notes.map(note=><p className="assumption" key={note}>{note}</p>)}
    <TableBrowser relations={current} edit={edit}/>
  </section>
}
