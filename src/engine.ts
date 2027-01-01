import type {Database, SqlValue, Statement} from 'sql.js'

export type Grid = {cols:string[], rows:SqlValue[][], count:number}
export type Step = {op:string, title:string, detail:string, clause:string, start:number, data:Grid}
export type Run = {steps:Step[], plan:Grid, elapsed:number, statements:number, readOnly:boolean}
export type Table = Grid & {name:string, types:string[], key:string, ids:SqlValue[], primary:boolean[]}
export type Edit = {sql:string, params:SqlValue[]}
export const quote = (s:string) => '"' + s.replaceAll('"','""') + '"'
export function rowCount(n:number){return n+' row'+(n===1?'':'s')}
const empty = ():Grid => ({cols:[],rows:[],count:0})
function collect(stmt:Statement,cap=5000){
  const grid=empty()
  // sql.js supports exact 64-bit reads even though its declaration omits this option.
  const exact=stmt as Statement & {get(params:null,config:{useBigInt:true}):(SqlValue|bigint)[]}
  while(stmt.step()){
    if(grid.count++ < cap) grid.rows.push(exact.get(null,{useBigInt:true}).map(value=>
      typeof value!=='bigint'?value:Number.isSafeInteger(Number(value))?Number(value):String(value)))
  }
  grid.cols=stmt.getColumnNames()
  return grid
}
function read(db:Database,text:string, cap?:number){
  const stmt=db.prepare(text)
  try{return collect(stmt,cap)}finally{stmt.free()}
}
export function catalog(db:Database):Table[]{
  const names=read(db,"SELECT name,type FROM sqlite_schema WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY rowid")
  return names.rows.flatMap(([n,kind])=>{
    const name=String(n), ref=quote(name)
    let info:Grid
    try{info=read(db,'PRAGMA table_info('+ref+')')}catch{return []}
    const types=info.rows.map(r=>String(r[2])),primary=info.rows.map(r=>!!r[5])
    let key=kind==='table'?['rowid','_rowid_','oid'].find(k=>!info.rows.some(r=>String(r[1]).toLowerCase()===k))||'':''
    let grid:Grid
    try {grid=read(db,'SELECT '+(key?key+', ':'')+'* FROM '+ref+' LIMIT 500')}
    catch{key='';grid=read(db,'SELECT * FROM '+ref+' LIMIT 500')}
    if(key)grid.cols.shift()
    if(grid.cols.length!==types.length)key=''
    const ids=grid.rows.map(row=>row.length>grid.cols.length?row.shift()!:null)
    const count=Number(read(db,'SELECT COUNT(*) FROM '+ref).rows[0][0])
    return [{...grid,count,name,key,ids,types,primary}]
  })
}

// Only inspect outer tokens. SQLite parses and evaluates every expression.
function scan(sql:string){
  const re=/--[^\n]*|\/\*[\s\S]*?\*\/|'(?:''|[^'])*'|"(?:""|[^"])*"|\x60(?:\x60\x60|[^\x60])*\x60|\[[^\]]*\]|[a-z_$\u0080-\uffff][\w$\u0080-\uffff]*|[(),;?]/gi
  const words:{w:string,s:number,e:number}[]=[]
  let depth=0
  for(const m of sql.matchAll(re)){
    const w=m[0].toUpperCase()
    if(w.startsWith('--')||w.startsWith('/*'))continue
    if(w===')')depth--
    if(depth===0)words.push({w,s:m.index!,e:m.index!+w.length})
    if(w==='(')depth++
  }
  return words
}
export function statementVerb(sql:string){
  const tokens=scan(sql).filter(t=>t.w!==';')
  if(tokens[0]?.w==='WITH')return tokens.find(t=>['SELECT','DELETE','INSERT','UPDATE','REPLACE','VALUES'].includes(t.w))?.w
  return tokens[0]?.w
}
const compact=(s:string)=>s.trim().replace(/\s+/g,' ')
const short=(s:string)=>compact(s).length>90?compact(s).slice(0,87)+'…':compact(s)
function logical(db:Database,sql:string,result:Grid,base:number,plan:Grid):Step[]{
  const words=scan(sql)
  const idx=(word:string)=>words.findIndex(x=>x.w===word)
  const si=idx('SELECT')
  const steps:Step[]=[]
  const add=(op:string,title:string,detail:string,start:number,end:number,data:Grid)=>{
    steps.push({op,title,detail,start:base+start,clause:sql.slice(start,end).trim(),data})
  }
  const finish=words.find(t=>t.w===';')?.s??sql.length
  const fallback=()=>{
    const list:Step[]=[]
    if(plan.count)list.push({op:'PLAN',title:'Query plan',detail:'SQLite describes its scans, searches and temporary tables below. These operations do not expose individual row snapshots.',start:base,clause:sql,data:plan})
    list.push({op:'RESULT',title:'Query result',detail:'SQLite evaluated the complete statement and returned '+rowCount(result.count)+'.',start:base,clause:sql,data:result})
    return list
  }
  if(si<0||!['SELECT','WITH'].includes(words[0].w)||['UNION','EXCEPT','INTERSECT'].some(s=>idx(s)>=0)||
    /\b(random|randomblob|changes|total_changes|last_insert_rowid)\s*\(|\?|\bcurrent_(timestamp|time|date)\b/i.test(sql))return fallback()
  const prefix=sql.slice(0,words[si].s)
  const distinct=words[si+1]?.w==='DISTINCT'
  const fields=words[si+(distinct||words[si+1]?.w==='ALL'?1:0)].e
  const clauses:{op:string,start:number,content:number}[]=[]
  for(let i=si+1;i<words.length;i++){
    const {w,s,e}=words[i]
    if(['FROM','WHERE','HAVING','WINDOW','LIMIT'].includes(w))clauses.push({op:w,start:s,content:e})
    if(['GROUP','ORDER'].includes(w)&&words[i+1]?.w==='BY')clauses.push({op:w+' BY',start:s,content:words[i+1].e})
    if(w==='JOIN'){
      let j=i
      while(j>si&&['INNER','CROSS','LEFT','RIGHT','FULL','NATURAL','OUTER'].includes(words[j-1].w))j--
      clauses.push({op:'JOIN',start:words[j].s,content:e})
    }
  }
  const at=(op:string)=>clauses.find(c=>c.op===op)
  const from=at('FROM')?.start??clauses[0]?.start??finish
  const projection=sql.slice(fields,from)
  const endOf=(c:typeof clauses[number])=>clauses[clauses.indexOf(c)+1]?.start??finish
  const select=(end:number,group=false)=>prefix+'SELECT '+projection+(group?'\n, COUNT(*) AS "group_size" ':' ')+sql.slice(from,end)
  try{
    if(si>0&&!/\bRECURSIVE\b/i.test(prefix)){
      const first=words[1]
      const cteName=sql.slice(first.s,first.e)
      const data=read(db,prefix+'SELECT * FROM '+cteName)
      add('WITH','Common table expression','Evaluate the named query ~'+cteName+'~ so its rows can be used below.',words[0].s,words[si].s,data)
    }
    for(const c of clauses){
      const end=endOf(c),value=short(sql.slice(c.content,end))
      const raw=()=>read(db,prefix+'SELECT * '+sql.slice(from,end))
      if(c.op==='FROM')add('FROM','Read source data','Read all available rows from ~'+value+'~ before applying the other clauses.',c.start,end,raw())
      if(c.op==='JOIN'){
        const kind=sql.slice(c.start,c.content).toUpperCase()
        const rule=kind.includes('FULL')?'Keep unmatched rows from both sides, filling missing values with NULL.':
          /LEFT|RIGHT/.test(kind)?'Keep unmatched '+(kind.includes('LEFT')?'left':'right')+' rows and fill missing values with NULL.':
          /\b(ON|USING)\b/i.test(value)||kind.includes('NATURAL')?'A row can appear once per match. Unmatched rows drop out.':'Pair each input row with every row on the right.'
        add('JOIN','Join tables','Join with ~'+value+'~. '+rule,c.start,end,raw())
      }
      if(c.op==='WHERE')add('WHERE','Filter rows','Keep only rows where ~'+value+'~. Rows that don’t match are removed.',c.start,end,raw())
      if(c.op==='GROUP BY')add(c.op,'Group rows','Combine rows with the same ~'+value+'~. Each group shows its calculated values and row count.',c.start,end,read(db,select(end,true)))
      if(c.op==='HAVING')add(c.op,'Filter groups','Keep only groups where ~'+value+'~ is true after aggregation.',c.start,end,read(db,select(end,true)))
    }
    const beforeSort=at('ORDER BY')?.start??at('LIMIT')?.start??finish
    const projected=(!distinct&&beforeSort===finish)?result:read(db,select(beforeSort))
    const isWindow=idx('OVER')>=0
    add('SELECT',isWindow?'Calculate window values':'Select columns',isWindow?'Compute window functions over the relevant rows and return the selected columns.':'Evaluate ~'+short(projection)+'~ to form the requested output columns.',words[si].s,from,projected)
    if(distinct)add('DISTINCT','Remove duplicates','Return each unique combination of selected values once.',words[si+1].s,fields,beforeSort===finish?result:read(db,sql.slice(0,beforeSort)))
    const order=at('ORDER BY'),limit=at('LIMIT')
    if(order){
      const by=short(sql.slice(order.content,endOf(order)))
      const rule=by.includes(',')?'Later keys break ties in earlier keys.':/\bDESC\b/i.test(by)?'Higher values come first.':'Lower values come first.'
      add(order.op,'Sort rows','Sort the result by ~'+by+'~. '+rule,order.start,endOf(order),limit?read(db,sql.slice(0,limit.start)):result)
    }
    if(limit)add('LIMIT','Limit results','Apply ~'+short(sql.slice(limit.start,finish))+'~ to the result and return '+rowCount(result.count)+'.',limit.start,finish,result)
    return steps
  }catch{return fallback()}
}

function changeTarget(sql:string){
  const tokens=scan(sql)
  const verb=tokens[0]?.w
  if(!['INSERT','UPDATE','DELETE','REPLACE'].includes(verb))return
  const at=verb==='UPDATE'?(tokens[1]?.w==='OR'?3:1):tokens.findIndex(t=>t.w===(verb==='DELETE'?'FROM':'INTO'))+1
  if(!at||!tokens[at])return
  const name=sql.slice(tokens[at].s,tokens[at].e)
  if(/^\s*\./.test(sql.slice(tokens[at].e)))return
  return name
}

export function execute(db:Database,source:string):Run{
  let result=empty(),last='',statements=0,base=0,offset=0,readOnly=true
  let target:string|undefined,before:Grid|undefined
  const now=performance.now()
  for(const statement of db.iterateStatements(source)){
    last=statement.getSQL()
    base=source.indexOf(last,offset)
    if(base<0)base=offset
    offset=base+last.length
    statements++
    const first=scan(last)[0]?.w
    if(!['SELECT','EXPLAIN','VALUES'].includes(first)&&!(first==='WITH'&&!scan(last).some(x=>['UPDATE','REPLACE','INSERT','DELETE'].includes(x.w))))readOnly=false
    target=changeTarget(last)
    before=target?read(db,'SELECT * FROM '+target):undefined
    result=collect(statement)
  }
  if(!statements)throw Error('Enter a SQL statement to run.')
  const elapsed=performance.now()-now
  // Capture sqlite3_changes before EXPLAIN can reset the connection's count.
  const changed=db.getRowsModified()
  let plan=empty()
  try{plan=read(db,'EXPLAIN QUERY PLAN '+last)}catch{/* SQLite cannot explain all commands. */}
  let steps:Step[]
  const verb=scan(last)[0]?.w||'SQL'
  if(['SELECT','WITH','VALUES'].includes(verb)&&!scan(last).some(x=>['UPDATE','INSERT','DELETE','REPLACE'].includes(x.w)))steps=logical(db,last,result,base,plan)
  else{
    const change=['UPDATE','DELETE','INSERT','REPLACE'].includes(verb)
    const returns=!!result.cols.length
    if(!returns)result={cols:[change?'rows_changed':'status'],rows:[[change?changed:'Success']],count:1}
    const summary={clause:last,start:base}
    steps=[{...summary,op:verb,title:'Statement complete',detail:'SQLite executed the statement successfully.'+(change?' '+rowCount(changed)+' affected.':''),data:result}]
    if(target&&before){
      steps=[
        {...summary,op:'BEFORE',title:'Original data',detail:'Read ~'+target+'~ just before this statement ran.',data:before},
        {...summary,op:verb,title:'Apply changes',detail:'SQLite affected '+rowCount(changed)+' in ~'+target+'~. Compare the original rows with the updated table.',data:read(db,'SELECT * FROM '+target)},
        {...summary,op:'RESULT',title:'Statement result',detail:returns?'The RETURNING clause produced '+rowCount(result.count)+'.':'SQLite reports the number of rows directly changed by this statement.',data:result}
      ]
    }
  }
  if(statements>1)steps[0].detail=statements+' statements executed. Showing the last one. '+steps[0].detail
  return {steps,elapsed,plan,statements,readOnly}
}
