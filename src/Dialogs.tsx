import {useEffect,useRef,useState,type ReactNode} from 'react'
import {ArrowLeft,ArrowRight,BookOpen,Check,Database,Download,Plus,RotateCcw,Table2,Trash2,X} from 'lucide-react'
import {quote,rowCount,type Edit,type Table,type Grid} from './engine'
import {Cell} from './Visual'
export function Modal({title,icon,close,children}:{title:string,icon:ReactNode,close:()=>void,children:ReactNode}){
  const ref=useRef<HTMLDialogElement>(null)
  useEffect(()=>{ref.current!.showModal()},[])
  return <dialog ref={ref} onCancel={e=>{e.preventDefault();close()}} onClick={e=>{if(e.target===ref.current)close()}}>
    <div className="dialogbody"><div className="bar"><h2>{icon}{title}</h2><button className="icon" aria-label="Close" onClick={close}><X/></button></div>{children}</div>
  </dialog>
}
export function Guide({close}:{close:()=>void}){
  return <Modal close={close} title="How it works" icon={<BookOpen/>}><div className="guide">
    <h3>Practice with your own question</h3><p>Choose Paste question and include definitions like STUDENT(Student_id, Name, Age). Add numbered questions for separate SQL drafts. Preview the generated data and check the inferred types, keys and values. The generator uses local naming rules and looks for clues like quoted cities and amount thresholds. Use Edit data to adjust the rows.</p>
    <p>Use Check answer to test one statement on fresh copies of the original and varied sample data. Your edits stay separate. Choose Show hint for a clue, then Next hint if you need another. Automatic grading covers the bank example, the student examples and simple lists, counts and numeric filters. Other questions get SQLite feedback only.</p>
    <p>Run query applies changes to the shared practice database. Restore rows after trying a change such as DELETE. Exit practice returns to your main database. Choose Paste question and Resume practice to continue. One practice set is saved at a time in this browser.</p>
    <h3>Run SQLite in your browser</h3><p>Choose an example or write your own SQL. Press Ctrl + Enter (⌘ + Enter on Mac) to run it. Multiple statements run together and the last one is visualized. Complete transactions within a single run.</p>
    <h3>Follow the rows</h3><p>Play the sequence or select a step to highlight its clause. Hover over rows to trace matching values. Blue lines connect matching rows, while a red × shows where a row stops. Click a table heading for a larger view.</p>
    <h3>Logical steps and the actual plan</h3><p>Intermediate tables come from separate SQLite queries for the outer clauses. They illustrate logical processing. SQLite can optimize or reorder these operations. Ties and rows without ORDER BY have no guaranteed order. Subqueries and window functions run inside their containing steps.</p>
    <p>Open View final result to inspect SQLite’s query plan. For complex statements such as compound queries, you may see just the plan and the actual result. Previews keep up to 5,000 rows per step.</p>
    <h3>Edit the local database</h3><p>Expand tables to see columns. Use Edit data or run SQL statements to change the database. Changes to the main database are saved in this browser. Temporary objects last one run. Reset data restores all sample tables and removes your changes.</p>
  </div></Modal>
}
function download(grid:Grid){
  const data=[grid.cols,...grid.rows].map(row=>row.map(v=>{
    const text=v instanceof Uint8Array?Array.from(v,b=>b.toString(16).padStart(2,'0')).join(''):String(v??'')
    return '"'+text.replaceAll('"','""')+'"'
  }).join(',')).join('\r\n')
  const anchor=document.createElement('a')
  anchor.href=URL.createObjectURL(new Blob([data],{type:'text/csv;charset=utf-8;'}))
  anchor.download='queryflow.csv'
  anchor.click()
  setTimeout(()=>URL.revokeObjectURL(anchor.href),1000)
}
export function Results({title,grid,plan,close,time}:{title:string,grid:Grid,plan?:Grid,close:()=>void,time?:number}){
  const [showPlan,setShowPlan]=useState(false),[page,setPage]=useState(0)
  const data=showPlan?plan!:grid
  return <Modal title={title} icon={<Table2/>} close={close}>
    <div className="tools">
      {plan&&plan.count>0&&<div className="tabs">{['Results','Query plan'].map((s,i)=><button key={s} className={Number(showPlan)===i?'chosen':''} onClick={()=>{setShowPlan(!!i);setPage(0)}}>{s}</button>)}</div>}
      <span>{rowCount(data.count)}{data.count>data.rows.length?' · First '+data.rows.length+' available':''}{time!==undefined&&!showPlan?' · '+time.toFixed(2)+' ms':''}</span>
      <button className="secondary" onClick={()=>download(data)}><Download size={15}/>Export CSV</button>
    </div>
    <div className="gridwrap"><table><thead><tr>{data.cols.map((c,i)=><th key={i}>{c}</th>)}</tr></thead>
    <tbody>{data.rows.slice(page*50,(page+1)*50).map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}><Cell value={v} status={data.cols[j]==='status'}/></td>)}</tr>)}</tbody></table>
    {!data.count&&<div className="empty">No rows</div>}</div>
    {data.rows.length>50&&<div className="tools"><button className="icon" aria-label="Previous page" disabled={!page} onClick={()=>setPage(page-1)}><ArrowLeft/></button>Page {page+1} of {Math.ceil(data.rows.length/50)}<button className="icon" aria-label="Next page" disabled={(page+1)*50>=data.rows.length} onClick={()=>setPage(page+1)}><ArrowRight/></button></div>}
  </Modal>
}

export function EditData({tables,initial,close,save,reset,error,busy,practice}:{tables:Table[],initial:string,close:()=>void,save:(edits:Edit[])=>void,reset:()=>void,error:string,busy:boolean,practice?:boolean}){
  const [name,setName]=useState(initial)
  const [confirm,setConfirm]=useState(false)
  const [drafts,setDrafts]=useState(()=>tables.map(t=>t.rows.map((r,i)=>({index:i,cells:r.slice(),deleted:false}))))
  const at=tables.findIndex(t=>t.name===name), t=tables[at]
  const rows=drafts[at]
  function update(){setDrafts([...drafts])}
  const edits:Edit[]=[]
  drafts.forEach((draft,k)=>{
    const table=tables[k],target=quote(table.name)
    draft.forEach(({index,cells,deleted})=>{
      const key=table.ids[index]
      if(index<0){
        if(!deleted)edits.push({sql:'INSERT INTO '+target+' VALUES ('+cells.map(()=>'?').join(',')+')',params:cells})
      }else if(deleted)edits.push({sql:'DELETE FROM '+target+' WHERE '+table.key+'=?',params:[key]})
      else{
        const changed=table.cols.flatMap((_,j)=>cells[j]!==table.rows[index][j]?[j]:[])
        if(changed.length)edits.push({sql:'UPDATE '+target+' SET '+changed.map(j=>quote(table.cols[j])+'=?').join(',')+' WHERE '+table.key+'=?',params:[...changed.map(j=>cells[j]),key]})
      }
    })
  })
  const wrap=useRef<HTMLDivElement>(null)
  return <Modal title="Edit data" icon={<Database/>} close={close}>
    {confirm?<div className="guide"><h3>{practice?'Restore practice data?':'Reset the entire database?'}</h3><p>{practice?'Replace changes in the practice database with the generated sample rows. Your drafts and main database stay intact.':'This removes your changes and any custom tables, then restores the original sample data.'}</p><div className="tools"><button className="secondary" onClick={()=>setConfirm(false)}>Cancel</button><button className="danger" disabled={busy} onClick={reset}>Reset database</button></div>{error&&<p className="error">{error}</p>}</div>:<>
      {t?<><div className="tools"><select value={name} onChange={e=>setName(e.target.value)} aria-label="Edit table">{tables.map(d=><option key={d.name}>{d.name}</option>)}</select>
        <span>{rowCount(t.count)}{t.count>500&&' · First 500 shown'}</span>
        {t.key&&<button className="secondary" onClick={()=>{rows.push({index:-1,cells:t.cols.map(()=>null),deleted:false});update();requestAnimationFrame(()=>{wrap.current!.scrollTop=wrap.current!.scrollHeight})}}><Plus size={15}/>Add row</button>}</div>
        <div className="gridwrap" ref={wrap}><table className="editgrid"><thead><tr>{t.cols.map((c,i)=><th key={i}>{c}</th>)}<th/></tr></thead>
          <tbody>{rows.map((row,i)=>row.deleted?null:<tr key={i}>{row.cells.map((v,j)=><td key={j}>
            <input aria-label={t.cols[j]+' row '+(i+1)} disabled={!t.key||v instanceof Uint8Array} placeholder="NULL" value={String(v??'')} onChange={e=>{row.cells[j]=e.target.value===''?null:e.target.value;update()}}/></td>)}
            <td><button className="icon trash" disabled={!t.key} aria-label={'Delete row '+(i+1)} onClick={()=>{row.deleted=true;update()}}><Trash2/></button></td>
          </tr>)}</tbody></table></div>
        <p className="hint">{t.key?'Clearing a cell sets it to NULL. Leave an integer primary key blank to auto-assign it.':'Use SQL to change tables without a rowid or with generated columns. Views are read-only here.'}</p></>:<p className="hint">Create a table with SQL or reset the sample data.</p>}
      {error&&<p className="hint error">{error}</p>}
      <div className="dialogfoot"><button className="reset" onClick={()=>setConfirm(true)}><RotateCcw size={15}/>Reset data</button><button className="secondary" onClick={close}>Cancel</button><button className="primary" disabled={busy||!edits.length} onClick={()=>save(edits)}><Check size={16}/>Save changes</button></div>
    </>}
  </Modal>
}
