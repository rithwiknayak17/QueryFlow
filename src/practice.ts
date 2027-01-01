import type { Database } from 'sql.js'
import { quote } from './engine.ts'

export type Field = {
  name: string
  type: 'INTEGER' | 'REAL' | 'TEXT'
  primary?: boolean
  reference?: {table: string, key: string}
}
export type Relation = {
  name: string
  fields: Field[]
  rows: (string | number)[][]
}
export type Practice = {relations: Relation[], tasks: string[], notes: string[]}

const norm = (s: string) => s.toLowerCase().replaceAll('_','')
const singular = (s: string) => norm(s).replace(/branches$/, 'branch').replace(/ies$/,'y').replace(/s$/, '')
const identity = /^(?:usn|ssn|isbn|roll|regnum)$|(?:id|no|num|number|code)$/
const generic = /^(id|no|number|code|name|type|date|city|amount|address|phone|age|price|status|year|title|email)$/
const numeric = /(?:age|quantity|amount|cost|fee|fees|price|salary|balance|assets|credits|sem|semester|marks?|score|rating|year|stock|units|pages|total|points|duration|count|population|capacity|gradepoint|hours|percent|discount|cgpa|gpa)$/
const compact = (s:string) => s.trim().replace(/\s+/g,' ')

function parseField(raw: string, table:string): Field {
  // Accept textbook notation and simple SQL type hints. Never splice input into SQL.
  const match = raw.trim().match(/^([A-Za-z_]\w*)\s*(?:\*|#)?\s*(?::\s*)?(?:(int(?:eger)?|smallint|bigint|number|numeric|decimal|float|double|real|text|string|date|datetime|timestamp|n?varchar2?|char|boolean)\b\s*(?:\(\s*\d+(?:\s*,\s*\d+)?\s*\))?)?\s*(?:\(?\s*(primary\s+key|pk|fk|foreign\s+key)\s*\)?)?\s*(?:not\s+null)?$/i)
  if(!match) throw Error('Check the column “'+compact(raw).slice(0,55)+'” in '+table+'. Use comma-separated column names with optional types.')
  const [,name,hint='',key=''] = match
  const column = norm(name)
  const type = hint ? (/int|boolean/i.test(hint)?'INTEGER':/numeric|number|decimal|real|double|float/i.test(hint)?'REAL':'TEXT')
    : /phone|mobile|postal|zip|pin(code)?$/.test(column)?'TEXT'
    : /(?:cgpa|gpa|rating|percent)$/.test(column)?'REAL'
    : /(?:village|image|college|stage|language|page|message|paid)$/.test(column)?'TEXT'
    : identity.test(column)||numeric.test(column)?'INTEGER':'TEXT'
  return {name,type,primary:/^p/i.test(key)}
}

function parseSchema(source:string) {
  const tables: Relation[]=[]
  // Balanced parentheses allow decimal precision, type widths and PK annotations.
  const starts=/\b([A-Za-z_]\w*)\s*\(/g
  let match: RegExpExecArray|null, last=0
  while((match=starts.exec(source))){
    const name=match[1]
    if(last&&/(?:^|\s)(?:\d+[.)]|\(\d+\))\s*[a-z]/i.test(source.slice(last,match.index)))break
    if(/^(?:sum|min|max|avg|count|in|exists|and|or|values|key|check|length|round|distinct|following|note|database|schema|table|queries|sql)$/i.test(name))continue
    let depth=1, fieldStart=starts.lastIndex, pos=fieldStart
    const parts:string[]=[]
    for(;pos<source.length;pos++){
      const ch=source[pos]
      if(ch==='(')depth++
      if(ch===')')depth--
      if(!depth || (depth===1&&ch===',')){
        parts.push(source.slice(fieldStart,pos))
        fieldStart=pos+1
      }
      if(!depth)break
    }
    if(depth)throw Error('Missing a closing parenthesis for '+name+'.')
    if(/^sqlite_/i.test(name))throw Error('SQLite reserves names beginning with sqlite_. Rename '+name+'.')
    if(tables.some(t=>t.name.toLowerCase()===name.toLowerCase()))throw Error('Table '+name+' appears twice. Keep just one definition.')
    if(parts.length>50||tables.length>=24)throw Error('Use up to 24 tables and 50 columns per table.')
    const fields=parts.map(p=>parseField(p,name))
    if(new Set(fields.map(f=>f.name.toLowerCase())).size!==fields.length)throw Error('Duplicate column name in '+name+'.')
    if(fields.filter(f=>f.primary).length>1)throw Error('Use one primary key per table or omit key annotations in '+name+'.')
    tables.push({name,fields,rows:[]})
    starts.lastIndex=last=pos+1
  }
  if(!tables.length)throw Error('Include the table names and columns, for example STUDENT(Student_id, Name, Age).')
  return {tables,last}
}

function linkTables(tables:Relation[]){
  // Establish unambiguous keys first, even when a child appears before its parent.
  for(const t of tables){
    if(t.fields.some(f=>f.primary))continue
    const stem=singular(t.name)
    const preferred=t.fields.find(f=>[stem+'id',stem+'no',stem+'number',stem+'code','id'].includes(norm(f.name)))
    if(preferred)preferred.primary=true
  }
  const parents=(t:Relation,f:Field)=>tables.flatMap(parent=>{
    if(parent===t)return []
    const pk=parent.fields.find(c=>c.primary)
    if(!pk)return []
    const k=norm(pk.name), col=norm(f.name)
    return (col===k||col===singular(parent.name)+k)?[{parent,pk}]:[]
  })
  for(const t of tables){
    if(t.fields.some(f=>f.primary))continue
    const key=t.fields.find(f=>{
      const col=norm(f.name)
      if(!identity.test(col)||parents(t,f).length)return false
      return !tables.some(other=>other!==t&&norm(other.fields[0].name)===col&&
        (t.fields[0]!==f||other.fields.filter(o=>identity.test(norm(o.name))).length<t.fields.filter(o=>identity.test(norm(o.name))).length))
    })
    if(key)key.primary=true
  }
  for(const t of tables)for(const f of t.fields){
    if(f.primary||generic.test(norm(f.name)))continue
    const candidates=parents(t,f)
    if(candidates.length===1){
      const {parent,pk}=candidates[0]
      f.type=pk.type
      f.reference={table:parent.name,key:pk.name}
    }
  }
}

function splitTasks(tail:string){
  const body=tail.replace(/^[\s.;:,-]*(?:(?:write|answer|solve|perform)\s+(?:the\s+)?(?:following\s+)?(?:sql\s+)?(?:queries|questions|statements|operations)\s*(?:to|for(?:\s+the\s+following)?)?)?[\s:.-]*/i,'')
  const starts=[...body.matchAll(/(?:^|[\s:])(?:q(?:uestion)?\s*)?(?:\(\d{1,2}\)|\d{1,2}[.):]|[a-z][.)])\s*(?=[a-z])/gim)]
  if(starts.length)return starts.map((m,i)=>compact(body.slice(m.index!+m[0].length,starts[i+1]?.index))).filter(Boolean)
  return body.split(/\n+/).filter(s=>s.trim()&&!/^\s*(?:notes?|constraints?)\s*:/i.test(s))
    .join(' ').split(/(?:^|\s)[•-]\s+/).map(compact).filter(Boolean)
}

const names=['Asha Rao','Nikhil Bhat','Meera Das','Arjun Kumar','Sara Ali','Dev Shetty','Priya Jain','Kiran Roy','Neha Shah','Ravi Pai']
const cities=['Mangaluru','Bengaluru','Mysuru','Udupi','Hubballi','Pune','Chennai','Kochi']
const departments=['CSE','ECE','Mechanical','Civil','IT','Finance','HR','Sales']
const courses=['Databases','Networks','Data Structures','Statistics','Operating Systems','Algorithms','Calculus','Electronics']
const bankNames=['Coastal Bank','Kaveri Bank','Valley Bank','Western Bank','Metro Bank','Lake Bank']
const branchOrder=[0,1,2,0,3,4,5,6,2,1]
const balances=[850000,235000,120000,95000,320000,510000,150000,410000,75000,115000]
const pick = <T,>(list:T[],i:number)=>list[i%list.length]

function hints(text:string,tasks:string[]){
  const prompt=tasks.join(' ')
  const quoted=[...prompt.matchAll(/["']([^"'\n]{1,42})["']/g)].map(m=>compact(m[1])).filter(Boolean)
  const focus=prompt.match(/["']([^"']{1,42})["']\s+branch\b/i)?.[1]??
    prompt.match(/\b([A-Z][a-z]{3,})\s+branch\b/)?.[1]??
    quoted.find(q=>!/^(savings|recurrent|fixed deposit)$/i.test(q))
  const cutoff=tasks.join(' ').match(/(?:above|over|more than|greater than|less than|below|exceed(?:s|ing)?|at least|[<>]=?)\s*(?:rs\.?|inr|₹|\$)?\s*(\d[\d,]*(?:\.\d+)?)/i)
  const limit=cutoff?Number(cutoff[1].replaceAll(',','')):undefined
  const options=new Map<string,string[]>()
  const notes=text.split(/\bwrite\s+(?:the\s+)?(?:following\s+)?(?:sql\s+)?queries\b/i)[0]
  for(const m of notes.matchAll(/(\w+)\s+(?:(?:may be|can be|is)(?: (?:one of|(?:of )?(?:the )?following))?|values?)\s*:?\s*([^\n.;]+)/gi)){
    const values=m[2].split(/\s*(?:,|\bor\b|\|)\s*/i).map(v=>v.replace(/['"]/g,'').trim()).filter(Boolean)
    if(values.length>1)options.set(norm(m[1]),values)
  }
  return {focus,quoted,options,limit:limit&&Number.isSafeInteger(limit)?limit:undefined}
}

function valueFor(table:Relation,f:Field,i:number,h:ReturnType<typeof hints>,base:number){
  const c=norm(f.name), entity=singular(table.name)
  const branch=entity==='branch'
  const number=[32,65,48,21,81,99,53,73,36,92][i%10]
  const address=pick([h.focus||cities[0],...cities.slice(1)],branch?pick(branchOrder,i):i)
  const choices=h.options.get(c)
  if(f.primary)return f.type==='TEXT'?table.name.slice(0,2).toUpperCase()+String(base+i):base+i
  if(choices)return pick(choices,i)
  if(/phone|mobile/.test(c))return '000000'+(1001+i)
  if(f.type!=='TEXT'){
    if(/assets$/.test(c))return number*10000000
    if(/balance$/.test(c))return pick(balances,i)
    if(/year$/.test(c))return 2020+i%6
    if(/sem(ester)?$/.test(c))return i%8+1
    if(/credits?$/.test(c))return 2+i%4
    if(/gpa$/.test(c))return 6+number/25
    if(/rating$/.test(c))return 1+i%5
    const limit=h.limit??(/salary/.test(c)?50000:/amount/.test(c)&&entity==='loan'?500000:undefined)
    if(limit&&/salary|amount|price|cost|marks|score|quantity/.test(c)){
      return i===1?limit:Math.round(limit*number/50)
    }
    if(/age$/.test(c))return 18+number%(/student/.test(entity)?8:46)
    if(identity.test(c))return 101+i
    return number
  }
  if(/accounttype|acctype/.test(c))return pick(['Savings','Recurrent','Fixed Deposit'],i)
  if(/bankname/.test(c))return pick(bankNames,i)
  if(/branchname|city|location|address|town|place/.test(c)||branch&&c==='name')return address
  if(/department|dept|branch$/.test(c)||/dept|department/.test(entity)&&/name$/.test(c))return pick([...h.quoted,...departments],i)
  if(/course|subject/.test(c)||/course|subject/.test(entity)&&/name|title/.test(c))return pick(courses,i)
  if(/date|dob|joined|hired/.test(c))return (/dob|birth/.test(c)?1995+i:2023+i%3)+'-0'+(i%9+1)+'-15'
  if(/email/.test(c))return 'student'+(i+1)+'@example.com'
  if(/gender|sex/.test(c))return i%2?'M':'F'
  if(/status/.test(c))return pick([...h.quoted,'Active','Pending','Inactive'],i)
  if(/name|author|student|teacher|customer|manager|employee/.test(c)&&!/book|product|item/.test(entity))return pick(names,i)
  if(h.quoted.length&&i%3===0)return pick(h.quoted,i/3)
  return f.name.replaceAll('_',' ')+' '+(i+1)
}

export function generatePractice(raw:string):Practice {
  if(raw.length>30000)throw Error('Use a question of 30,000 characters or fewer.')
  const text=raw.replace(/\r\n?/g,'\n').replace(/\\(?:n|\s*)/g,'\n').replace(/[“”]/g,'"').replace(/[‘’]/g,"'").replace(/[\x60*]{2,}/g,'')
  const header=text.search(/\b(?:write|answer|solve|perform)\s+(?:the\s+)?(?:following\s+)?(?:sql\s+)?(?:queries|questions|statements|operations)\b/i)
  const {tables,last}=parseSchema(header>0?text.slice(0,header):text)
  const tasks=splitTasks(text.slice(header>=last?header:last))
  const notes:string[]=[]
  linkTables(tables)
  const h=hints(text.slice(last),tasks)
  const branch=tables.find(t=>singular(t.name)==='branch')
  const name=branch?.fields.find(f=>norm(f.name)==='branchname')
  if(branch&&name&&!branch.fields.some(f=>/city|location|address/i.test(f.name))&&/\bcity\b/i.test(text)){
    notes.push('No city column was listed. '+branch.name+'.'+name.name+' holds the city, including '+(h.focus||cities[0])+'.')
  }
  for(const [index,t] of tables.entries()){
    const count=singular(t.name)==='branch'?6:t.fields.some(f=>f.reference)?10:8
    t.rows=Array.from({length:count},(_,i)=>t.fields.map(f=>valueFor(t,f,i,h,101+index*100)))
  }
  // Resolve links after constructing all keys so input order does not matter.
  for(const t of tables)for(const [j,f] of t.fields.entries()){
    if(!f.reference)continue
    const parent=tables.find(p=>p.name===f.reference!.table)!
    const key=parent.fields.findIndex(p=>p.primary)
    const offsets=singular(parent.name)==='customer'||t.fields.slice(0,j).some(field=>field.reference)
      ?[0,1,2,0,3,4,5,6,1,3]:[0,1,0,3,2,4,3,5,2,1]
    t.rows.forEach((row,i)=>{row[j]=pick(parent.rows,offsets[i])[key]})
  }
  return {relations:tables,tasks,notes}
}

export function installPractice(db:Database,practice:Practice){
  db.run('PRAGMA foreign_keys=ON; BEGIN; PRAGMA defer_foreign_keys=ON')
  try{
    for(const t of practice.relations){
      const columns=t.fields.map(f=>quote(f.name)+' '+f.type+(f.primary?' PRIMARY KEY':'')+
        (f.reference?' REFERENCES '+quote(f.reference.table)+'('+quote(f.reference.key)+')':''))
      db.run('CREATE TABLE '+quote(t.name)+' ('+columns.join(', ')+')')
    }
    for(const t of practice.relations){
      const stmt=db.prepare('INSERT INTO '+quote(t.name)+' VALUES ('+t.fields.map(()=>'?').join(',')+')')
      try{for(const row of t.rows)stmt.run(row)}finally{stmt.free()}
    }
    db.run('COMMIT')
  }catch(e){db.run('ROLLBACK');throw e}
}
