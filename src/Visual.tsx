import {useEffect,useRef,useState} from 'react'
import {ArrowDownWideNarrow,ArrowRight,ArrowUpRight,Boxes,ChevronDown,ChevronsLeftRightEllipsis,CircleX,Columns3,Database,Filter,GitMerge,Group,Layers,Lightbulb,ListFilter,Maximize2,Pause,Play,RotateCcw,Rows3,ScanLine,SkipBack,SkipForward,Table2,Workflow,X, type LucideIcon} from 'lucide-react'
import type {Grid,Run,Step} from './engine'
import {rowCount} from './engine'

const symbols:Record<string,LucideIcon>={'FROM':Table2,WHERE:Filter,'GROUP BY':Group,HAVING:ListFilter,SELECT:Columns3,'ORDER BY':ArrowDownWideNarrow,LIMIT:Rows3,DISTINCT:Layers,JOIN:GitMerge,WITH:Boxes,PLAN:ScanLine}
export type Preview=(title:string,data:Grid,final?:boolean)=>void
export function Cell({value,status=false}:{value:Grid['rows'][number][number],status?:boolean}){
  if(value===null)return <i className="null">NULL</i>
  const label=value instanceof Uint8Array?'0x'+Array.from(value,b=>b.toString(16).padStart(2,'0')).join(''):String(value)
  return status&&['Paid','Pending','Refunded'].includes(label)?<span className={'status '+label}>{label}</span>:<span title={label}>{label}</span>
}

const matchingOps=['WHERE','HAVING','ORDER BY','LIMIT','DISTINCT','DELETE']
function joinSources(before:Grid,after:Grid){
  if(before.count>before.rows.length||after.count>after.rows.length||
    !before.cols.every((c,i)=>after.cols[i]===c))return null
  const keys=new Map(before.rows.map((r,i)=>[JSON.stringify(r),i]))
  if(keys.size!==before.count)return null
  const parents=after.rows.map(r=>keys.get(JSON.stringify(r.slice(0,before.cols.length)))??-1)
  return parents.includes(-1)?null:parents
}

function changes(grid:Grid,other:Grid){
  const pool=new Map<string,number>()
  for(const r of other.rows){
    const key=JSON.stringify(r)
    pool.set(key,(pool.get(key)??0)+1)
  }
  return grid.rows.map(r=>{
    const key=JSON.stringify(r),n=pool.get(key)??0
    pool.set(key,n-1)
    return n<=0
  })
}
function mapping(before:Grid,step:Step){
  const after=step.data
  if(matchingOps.includes(step.op)){
    const pool=new Map<string,number[]>()
    after.rows.forEach((r,i)=>{
      const k=JSON.stringify(r)
      if(!pool.has(k))pool.set(k,[])
      pool.get(k)!.push(i)
    })
    const links=before.rows.map(r=>pool.get(JSON.stringify(r))?.shift()??-1)
    if(links.filter(i=>i!==-1).length===after.count&&before.count===before.rows.length)return links
  }
  if(step.op==='GROUP BY'&&before.count===before.rows.length){
    // Draw group links only when keys and SQLite group sizes agree.
    const b=before.cols.findIndex(c=>c.toLowerCase()===after.cols[0]?.toLowerCase())
    if(b!==-1&&new Set(after.rows.map(r=>r[0])).size===after.count){
      const keys=new Map(after.rows.map((r,i)=>[r[0],i]))
      const links=before.rows.map(r=>keys.get(r[b])??-1)
      const counts=Array(after.count).fill(0)
      links.forEach(i=>counts[i]++)
      if(!links.includes(-1)&&after.rows.every((r,i)=>r.at(-1)===counts[i]))return links
    }
  }
  if(step.op==='SELECT'&&before.count===after.count&&before.count===before.rows.length){
    const pairs=after.cols.map(c=>before.cols.indexOf(c))
    if(pairs.some(i=>i>=0)&&after.rows.every((r,i)=>r.every((v,j)=>pairs[j]<0||before.rows[i][pairs[j]]===v)))return after.rows.map((_,i)=>i)
  }
  return null
}

function FlowTables({step,input,preview}:{step:Step,input?:Grid,preview:Preview}){
  const out=step.data
  const [hover,setHover]=useState<number|null>(null)
  const parents=input&&step.op==='JOIN'?joinSources(input,out):null
  const links=input?mapping(input,step):null
  const compare=input&&['UPDATE','INSERT','REPLACE'].includes(step.op)&&input.rows.length===input.count&&out.rows.length===out.count
  const old=compare?changes(input!,out):[], fresh=compare?changes(out,input!):[]
  const an=Math.min(8,input?.count??0),bn=Math.min(8,out.count),height=Math.max(an,bn,1)
  const y=(i:number,n:number)=>((height-n)/2+i+.5)/height*100
  const removed=links?.filter(l=>l===-1).length||0
  const filter=['WHERE','HAVING','LIMIT','DISTINCT','DELETE'].includes(step.op)
  const hot=hover!==null&&hover>=0
  const paths=parents
    ?parents.slice(0,8).flatMap((i,j)=>i<8?[[i,j]]:[])
    :links?.slice(0,8).flatMap((j,i)=>j<8?[[i,j]]:[])
  if(parents)for(let i=0;i<an;i++)if(!parents.includes(i))paths!.push([i,-1])
  function table(grid:Grid,left:boolean){
    const title=left?'Input':input?'Output':step.op==='FROM'?'Source table':step.op==='PLAN'?'Query plan':'Result'
    return <section className={'flowtable '+(left?'before':'after')}>
      <button className="tabletitle" onClick={()=>preview(title,grid)} title={'Expand '+title.toLowerCase()}>
        <Table2 size={17}/>{title}<span className="count">{rowCount(grid.count)}</span><Maximize2 className="expand" size={14}/>
      </button>
      <div className="table-scroll">
        <table><thead><tr>{grid.cols.map((c,i)=><th key={i} title={c}>{c}</th>)}</tr></thead>
        <tbody>{grid.rows.slice(0,8).map((r,i)=>{
          const dest=parents?(left?i:parents[i]):left?links?.[i]:i
          const dropped=dest===-1||(parents&&left&&!parents.includes(i))||(left&&old[i])
          return <tr key={i} onMouseEnter={()=>setHover(dest??null)} onMouseLeave={()=>setHover(null)}
          className={(dropped?'dropped ':'')+(!left&&fresh[i]?'changed ':'')+((links||parents)&&hot&&dest===hover?'hot':'')} style={{animationDelay:(left?i*30:170+i*40)+'ms'}}>
            {r.map((v,j)=><td key={j}><Cell value={v} status={grid.cols[j]==='status'}/></td>)}
          </tr>
        })}</tbody></table>
        {!grid.count&&<div className="empty">No rows</div>}
      </div>
      {grid.count>8&&<button className="more" onClick={()=>preview(title,grid)}>Showing first 8 · View more</button>}
    </section>
  }
  return <>
    <div className="canvas">
      <div className={'diagram '+(!input?'single':'')}>
        {input&&table(input,true)}
        {input&&<div className="bridge" style={{height:'calc(var(--row) * '+height+')'}}>
          {paths?<><svg viewBox="0 0 100 100" preserveAspectRatio="none">
            {paths.map(([i,j],k)=>{
              const a=y(i,an),b=y(j,bn)
              if(j>=8)return null
              return <path key={k} className={j<0?'cut':hot&&(parents?i:j)===hover?'lit':''} d={j<0?'M 0 '+a+' H 39':'M 0 '+a+' C 48 '+a+' 52 '+b+' 100 '+b}/>
            })}</svg>
            {paths.map(([i,j],k)=><div key={k} className={j===-1?'stop':'point'} style={{top:y(i,an)+'%'}}>{j<0&&<X size={11} strokeWidth={3}/>}</div>)}
            {out.rows.slice(0,8).map((_,i)=>paths.some(([,dest])=>dest===i)&&<div key={i} className="point end" style={{top:y(i,bn)+'%'}}/>)}
          </>:<span className="generic-arrow"><ArrowRight size={21}/></span>}
        </div>}
        {table(out,false)}
      </div>
    </div>
    <div className="flowfoot">
      <div className="legend">{links&&filter?<><span><i/>{rowCount(input!.count-removed)} kept</span><span><CircleX size={15}/>{rowCount(removed)} removed</span></>:<span><Database size={15}/>{rowCount(out.count)} · {out.cols.length} column{out.cols.length===1?'':'s'}</span>}</div>
      <button className="result-link" onClick={()=>preview('Final result',out,true)}>View final result <ArrowUpRight size={16}/></button>
    </div>
  </>
}
export default function Visual({run,index,go,playing,play,preview}:{run:Run,index:number,go:(n:number)=>void,playing:boolean,play:(on:boolean)=>void,preview:Preview}){
  const step=run.steps[index],total=run.steps.length
  const [speed,setSpeed]=useState(1)
  const timeline=useRef<HTMLDivElement>(null)
  useEffect(()=>{
    if(!playing)return
    if(index===total-1){play(false);return}
    const t=setTimeout(()=>go(index+1),2600/speed)
    return ()=>clearTimeout(t)
  },[playing,index,speed,total])
  useEffect(()=>{
    const wrap=timeline.current!,btn=wrap.querySelector<HTMLButtonElement>('.active')!
    if(wrap.scrollWidth>wrap.clientWidth)wrap.scrollTo({left:btn.offsetLeft+btn.offsetWidth/2-wrap.clientWidth/2,behavior:'smooth'})
  },[index,run])
  const seek=(n:number)=>{play(false);go(n)}
  const toggle=()=>{if(index===total-1)go(0);play(!playing)}
  const prev=run.steps[index-1]
  return <section className="panel visual">
    <div className="bar flowbar">
      <h2><Workflow/>Execution flow</h2>
      <span className="progress">Step {index+1} of {total}</span>
      <div className="player">
        <button className="icon restart" onClick={()=>seek(0)} aria-label="Restart" title="Restart"><RotateCcw/></button>
        <button className="icon" disabled={index===0} onClick={()=>seek(index-1)} aria-label="Previous step" title="Previous step"><SkipBack/></button>
        <button className="play" disabled={total<2} onClick={toggle} aria-label={playing?'Pause':'Play'} title={playing?'Pause':'Play'}>{playing?<Pause/>:<Play/>}</button>
        <button className="icon" disabled={index===total-1} onClick={()=>seek(index+1)} aria-label="Next step" title="Next step"><SkipForward/></button>
        <label className="speed">{speed}x <ChevronDown size={14}/><select aria-label="Playback speed" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[.5,1,1.5,2,3].map(v=><option key={v} value={v}>{v}x</option>)}</select></label>
      </div>
    </div>
    <div className="timeline" ref={timeline}>
      {run.steps.map((s,i)=>{
        const Icon=symbols[s.op]||ChevronsLeftRightEllipsis
        return <button key={i} onClick={()=>seek(i)} aria-current={i===index?'step':undefined} title={s.clause} className={i===index?'active':i<index?'done':''}>
          <span><Icon size={20}/></span>{s.op}{i!==total-1&&<i/>}
        </button>})}
    </div>
    <div className="description" aria-live="polite"><div className="bulb"><Lightbulb size={21}/></div><div><h3>{step.title}</h3><p>{step.detail.split('~').map((part,i)=>i%2?<code key={i}>{part}</code>:part)}</p></div></div>
    <FlowTables key={index} step={step} input={prev&&prev.op!=='PLAN'&&prev.op!=='WITH'&&step.op!=='RESULT'?prev.data:undefined} preview={preview}/>
  </section>
}
