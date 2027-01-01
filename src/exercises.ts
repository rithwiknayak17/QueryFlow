import type {Practice,Relation} from './practice.ts'

type Row = Relation['rows'][number]
export type Target = {rows:Row[], width:number}
export type Exercise = {
  hints:string[]
  remove?:Relation
  vary:()=>void
  targets:()=>Target[]
}

const column = (t:Relation,field:string)=>t.fields.findIndex(f=>f.name.toLowerCase()===field)
const full = (t:Relation,rows=t.rows):Target=>({rows,width:t.fields.length})
const project = (rows:Row[],...cols:number[]):Target=>({rows:rows.map(row=>cols.map(c=>row[c])),width:cols.length})

// Match the whole task, not its position or a few keywords. Extra constraints
// must fall through to an ungraded check instead of receiving a false verdict.
function bank(sheet:Practice,q:string):Exercise|undefined {
  const find=(name:string)=>sheet.relations.find(t=>t.name.toLowerCase()===name)
  const customers=find('customer'), accounts=find('account'), branches=find('branch'), loans=find('loan')
  if(!customers||!accounts||!branches)return
  const id=column(customers,'customer_id'),name=column(customers,'customer_name')
  const owner=column(accounts,'customer_id'),office=column(accounts,'branch_id'),balance=column(accounts,'account_balance')
  const branch=column(branches,'branch_id'),city=column(branches,'branch_name'),assets=column(branches,'assets')
  if([id,name,owner,office,balance,branch,city,assets].includes(-1))return
  const moveCities=()=>{
    const cities=branches.rows.map(row=>row[city])
    branches.rows.forEach((row,i)=>{row[city]=cities[(i+1)%cities.length]})
  }
  const place=q.match(/^(?:find|list|show|retrieve) (?:all )?(?:the )?customers (?:who have|with) at ?least one ?account ?at ?(?:the|a) ?["']?([\w -]+?)["']? branch$/)
  if(place){
    const matches=(row:Row)=>String(row[city]).toLowerCase()===place[1]
    if(!branches.rows.some(matches))return
    return {
      hints:[
        'Trace one account back to both its owner and its branch. Which identifiers connect those records?',
        'What should happen if one person owns several qualifying accounts, or if two branches share a city?'
      ],
      vary(){
        moveCities()
        // Accounts and loans share the same initial generator offsets.
        // A query following the wrong relationship must not pass both cases.
        accounts.rows.forEach((r,i)=>{r[owner]=customers.rows[(i+2)%customers.rows.length][id]})
      },
      targets(){
        const offices=new Set(branches.rows.filter(matches).map(r=>r[branch]))
        const owners=new Set(accounts.rows.filter(r=>offices.has(r[office])).map(r=>r[owner]))
        const people=customers.rows.filter(r=>owners.has(r[id]))
        return [project(people,name),project(people,id,name),full(customers,people)]
      }
    }
  }
  if(/^(?:find|list|show|retrieve) (?:the )?names of (?:the )?depositors (?:with the highest account balance|who have deposited (?:the )?highest amount(?: among all the customers)?)$/.test(q)){
    return {
      hints:[
        'Compare individual account balances across the bank. Which record tells you who owns a balance?',
        'Would your result still include everyone if two depositors shared the top balance?'
      ],
      vary(){
        // The largest single balance and the largest combined total differ.
        accounts.rows.forEach((r,i)=>{r[balance]=i===2||i===5?910000:i===0||i===3?600000:100000+i*10000})
      },
      targets(){
        const top=Math.max(...accounts.rows.map(r=>Number(r[balance])))
        const owners=new Set(accounts.rows.filter(r=>r[balance]===top).map(r=>r[owner]))
        return [project(customers.rows.filter(r=>owners.has(r[id])),name)]
      }
    }
  }
  const loan=q.match(/^(?:find|list|show|retrieve) (?:the )?customer name and loan amount (?:for loans of|of a customer who borrowed a loan) (?:more than|above|over|greater than) (?:rs\.? ?|₹ ?)?([\d,]+)$/)
  if(loan&&loans){
    const amount=column(loans,'amount'),borrower=column(loans,'customer_id')
    const limit=Number(loan[1].replaceAll(',',''))
    if(amount<0||borrower<0||!Number.isSafeInteger(limit))return
    return {
      hints:[
        'Check that each amount is paired with the person who borrowed that particular loan.',
        'Think about a loan exactly at the threshold and another just one unit above it. Which ones qualify?'
      ],
      vary(){
        const people=loans.rows.map(r=>r[borrower])
        loans.rows.forEach((r,i)=>{
          r[amount]=limit+[0,-1,1,200][i%4]
          r[borrower]=people[(i+1)%people.length]
        })
      },
      targets(){
        const names=new Map(customers.rows.map(r=>[r[id],r[name]]))
        const qualifying=loans.rows.filter(r=>Number(r[amount])>limit)
        return [{width:2,rows:qualifying.map(r=>[names.get(r[borrower])!,r[amount]])}]
      }
    }
  }
  if(/^(?:find|list|show|retrieve) (?:the )?(?:details of )?(?:bank )?branch(?:es)? with (?:the )?maximum and minimum assets(?: among the various branches)?$/.test(q)){
    return {
      hints:[
        'The question asks for branch details. Can you identify each branch from the values you returned?',
        'Consider both ends of the range. Could multiple branches share either extreme?'
      ],
      vary(){
        branches.rows.forEach((r,i)=>{r[assets]=[400,100,900,900,100,350][i]*1000000})
      },
      targets(){
        const values=branches.rows.map(r=>Number(r[assets]))
        const lo=Math.min(...values),hi=Math.max(...values)
        return [full(branches,branches.rows.filter(r=>r[assets]===lo||r[assets]===hi))]
      }
    }
  }
  if(/^(?:demonstrate how you )?delete all account(?:s| tuples) at every branch (?:located )?in a specific city$/.test(q)
    &&!branches.fields.some(f=>/city|location|address/i.test(f.name))){
    // A city is the learner's choice. Keep that choice consistent across cases.
    const cities=[...new Set(branches.rows.map(r=>r[city]))]
    return {
      remove:accounts,
      hints:[
        'Choose one city from the practice data. Which records should remain after the change?',
        'A city can have several branches. How will your condition cover each of them and leave other cities alone?'
      ],
      vary(){
        moveCities()
        // Give every city multiple branches with accounts in the second case.
        const key=column(accounts,'acc_no')
        if(key<0)return
        cities.forEach((value,i)=>{
          const extra=branches.rows.find(r=>r[city]===value)!.slice()
          extra[branch]=8100+i
          branches.rows.push(extra)
          const account=accounts.rows[i].slice()
          account[key]=9100+i
          account[office]=extra[branch]
          accounts.rows.push(account)
        })
      },
      targets:()=>cities.map(value=>{
        const ids=new Set(branches.rows.filter(r=>r[city]===value).map(r=>r[branch]))
        return full(accounts,accounts.rows.filter(r=>!ids.has(r[office])))
      })
    }
  }
}

// Cover the linked student/course exercises in the paste dialog and README.
function enrollment(sheet:Practice,q:string):Exercise|undefined{
  const students=q.match(/^(?:which students are|find all students) enrolled in (more than one|two|at least two) courses?$/)
  const empty=q==='which courses have no students'
  if(!students&&!empty)return
  const find=(name:string)=>sheet.relations.find(t=>t.name.toLowerCase().replace(/s$/,'')===name)
  const student=find('student'),course=find('course'),links=find('enrollment')
  if(!student||!course||!links)return
  const person=student.fields.findIndex(f=>f.primary),subject=course.fields.findIndex(f=>f.primary)
  const sid=links.fields.findIndex(f=>f.reference?.table===student.name)
  const cid=links.fields.findIndex(f=>f.reference?.table===course.name)
  if([person,subject,sid,cid].includes(-1))return
  const table=empty?course:student,key=empty?subject:person
  const label=table.fields.findIndex(f=>/^(?:(?:course|student)_?)?(?:name|title)$/i.test(f.name))
  return {
    hints:empty?[
      'Where can you find the complete list of courses, including ones with no activity?',
      'Trace a course with no matching enrollment. At which step might it disappear?'
    ]:[
      'Decide what you need to count for each student. Can a course appear twice?',
      'Test your reasoning on a student with three courses. Should that person qualify?'
    ],
    vary(){
      links.rows.forEach((r,i)=>{
        r[sid]=student.rows[[0,0,0,1,2,2,3,4,5,6][i]][person]
        r[cid]=course.rows[[1,2,3,1,4,7,2,3,7,6][i]][subject]
      })
    },
    targets(){
      const rows=table.rows.filter(r=>{
        if(empty)return !links.rows.some(link=>link[cid]===r[key])
        const n=new Set(links.rows.filter(link=>link[sid]===r[key]).map(link=>link[cid])).size
        return students?.[1]==='two'?n===2:n>=2
      })
      const choices=[full(table,rows),project(rows,key)]
      if(label>=0)choices.push(project(rows,label),project(rows,key,label))
      return choices
    }
  }
}

const comparisons:Record<string,(a:number,b:number)=>boolean>={
  'above':(a,b)=>a>b,'over':(a,b)=>a>b,'more than':(a,b)=>a>b,'greater than':(a,b)=>a>b,
  'below':(a,b)=>a<b,'under':(a,b)=>a<b,'less than':(a,b)=>a<b,
  'at least':(a,b)=>a>=b,'at most':(a,b)=>a<=b
}

function simple(sheet:Practice,q:string):Exercise|undefined{
  const match=q.match(/^(find|show|list|retrieve|display|count) (?:all )?(?:the )?(names? of (?:all )?|number of )?(\w+)(?: (?:with|whose|where) (\w+) (?:is )?(above|over|more than|greater than|below|under|less than|at least|at most) (-?\d[\d,]*(?:\.\d+)?))?$/)
  if(!match)return
  const [,verb,projection,entity,field,comparison,number]=match
  const singular=(s:string)=>s.toLowerCase().replace(/branches$/,'branch').replace(/ies$/,'y').replace(/s$/,'')
  const tables=sheet.relations.filter(t=>singular(t.name)===singular(entity)||
    (singular(t.name)==='emp'&&singular(entity)==='employee'))
  if(tables.length!==1)return
  const table=tables[0]
  const count=verb==='count'||projection==='number of '
  const names=projection?.startsWith('name')
  const name=table.fields.findIndex(f=>['name',singular(table.name)+'name'].includes(f.name.toLowerCase().replaceAll('_','')))
  if(names&&(name<0||count))return
  const col=field?column(table,field):-1
  const limit=Number(number?.replaceAll(',',''))
  if(field&&(col<0||table.fields[col].type==='TEXT'||table.fields[col].primary||table.fields[col].reference||!Number.isFinite(limit)))return
  return {
    hints:[
      count?'Should the output contain one total or a separate record for each match?':
        names?'Which single detail does the question ask for?':'What information belongs in one complete record?',
      field?'Test a value right on the boundary. Does the wording include it?':'Check whether any records can be lost or repeated.'
    ],
    vary(){
      const row=table.rows[0].slice()
      table.fields.forEach((f,i)=>{
        if(f.primary)row[i]=f.type==='TEXT'?'extra-key':9001
        else if(!f.reference)row[i]=f.type==='TEXT'?'Extra '+f.name:42
      })
      table.rows.push(row)
      if(field)table.rows.forEach((r,i)=>{r[col]=limit+[-1,0,1][i%3]})
    },
    targets(){
      const rows=table.rows.filter(r=>!field||comparisons[comparison](Number(r[col]),limit))
      return [count?{width:1,rows:[[rows.length]]}:names?project(rows,name):full(table,rows)]
    }
  }
}

export function exerciseFor(sheet:Practice,index:number){
  const task=sheet.tasks[index]?.toLowerCase().replace(/[.?!]+$/,'').trim()
  if(!task)return
  return bank(sheet,task)??enrollment(sheet,task)??simple(sheet,task)
}
