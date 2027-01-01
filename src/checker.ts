import type {Database,SqlJsStatic,SqlValue} from 'sql.js'
import {quote,statementVerb} from './engine.ts'
import {exerciseFor,type Target} from './exercises.ts'
import {generatePractice,installPractice,type Practice} from './practice.ts'

export type Feedback = {status:'pass'|'retry'|'ungraded',message:string,hints:string[]}
type Result = {rows:SqlValue[][],width:number}
const retry=(message:string,...hints:string[]):Feedback=>({status:'retry',message,hints})
const rowKey=(row:SqlValue[])=>JSON.stringify(row)
const bag=(rows:SqlValue[][])=>JSON.stringify(rows.map(rowKey).sort())

// Ignore aliases and row order but preserve duplicates and value types.
// Align reordered columns by their values, then compare whole rows so that
// mixing up two customers' loan amounts still fails.
function matches(actual:Result,expected:Target){
  if(actual.width!==expected.width||actual.rows.length!==expected.rows.length)return false
  if(bag(actual.rows)===bag(expected.rows))return true
  const columns=(result:Result)=>Array.from({length:result.width},(_,i)=>
    JSON.stringify(result.rows.map(r=>JSON.stringify(r[i])).sort()))
  const actualCols=columns(actual)
  const order=columns(expected).map(col=>{
    const i=actualCols.indexOf(col)
    if(i>=0)actualCols[i]=''
    return i
  })
  return !order.includes(-1)&&bag(actual.rows.map(r=>order.map(i=>r[i])))===bag(expected.rows)
}

function mistake(error:unknown):Feedback {
  const message=String(error)
  if(/no such (table|column)/i.test(message))return retry('SQLite couldn’t find a table or column.',
    'Compare the spelling with the database panel. If you gave a table a nickname, check how you refer to it.')
  if(/ambiguous column/i.test(message))return retry('A column name could refer to more than one table.',
    'Which table should supply that value? Make its source clear wherever the name appears.')
  if(/aggregate|group by/i.test(message))return retry('SQLite couldn’t evaluate a summary calculation.',
    'Decide which conditions apply to individual rows and which apply to a whole group.')
  if(/foreign key/i.test(message))return retry('This change would break a link between tables.',
    'Which records depend on the ones you tried to remove?')
  return retry('SQLite couldn’t run this statement.',
    'Check the spelling, parentheses, quotes and clause order. Run query can show the exact SQLite error.')
}

function attempt(db:Database,sql:string,sheet:Practice,exercise:ReturnType<typeof exerciseFor>):Result|Feedback{
  let output:Result|undefined
  if(exercise&&!exercise.remove)db.run('PRAGMA query_only=ON')
  for(const stmt of db.iterateStatements(sql)){
    if(output)return retry('Check one statement at a time.','Keep only the statement for the current question in the editor.')
    const verb=statementVerb(stmt.getSQL())
    if(verb!=='SELECT'&&verb!=='VALUES'&&verb!=='DELETE'){
      return retry('This checker supports retrieval and deletion statements.','Review the action the exercise asks you to perform.')
    }
    if(exercise&&!!exercise.remove!==(verb==='DELETE')){
      return retry(exercise.remove?'This statement reads data without removing anything.':'This question asks you to retrieve data.',...exercise.hints)
    }
    output={rows:[],width:stmt.getColumnNames().length}
    while(stmt.step()){
      if(output.rows.length>=5000)return retry('The result is too large to check.','Look for a table link that might be multiplying rows.')
      output.rows.push(stmt.get())
    }
  }
  if(!output)return retry('Write one SQL statement to check.')
  if(exercise?.remove){
    for(const table of sheet.relations){
      const rows=db.exec('SELECT * FROM '+quote(table.name))[0]?.values??[]
      if(table===exercise.remove)output={rows,width:table.fields.length}
      else if(bag(rows)!==bag(table.rows))return retry('The change affected another table.',...exercise.hints)
    }
  }
  return output
}

// No workspace bytes enter this function. Even a successful DELETE is discarded.
export function checkAnswer(SQL:SqlJsStatic,question:string,index:number,sql:string):Feedback {
  const sheet=generatePractice(question)
  const exercise=exerciseFor(sheet,index)
  let allowed:number[]|undefined
  for(const alternate of [false,true]){
    if(alternate)exercise?.vary()
    const db=new SQL.Database()
    try{
      installPractice(db,sheet)
      let result:Result|Feedback
      try{result=attempt(db,sql,sheet,exercise)}catch(e){return mistake(e)}
      if('status' in result)return result
      if(!exercise)return {
        status:'ungraded',message:'SQLite ran your statement. Automatic grading isn’t available for this wording.',
        hints:['What should one row represent? Compare the requested fields with your output.',
          'Try a boundary case or a repeated value in the practice data, then inspect the execution steps.']
      }
      const targets=exercise.targets()
      const candidates=allowed??targets.map((_,i)=>i)
      allowed=candidates.filter(i=>matches(result,targets[i]))
      if(allowed.length)continue
      const hints=exercise.hints
      if(alternate)return retry('The sample passed, but a second set of rows exposed a mismatch.',...hints)
      if(exercise.remove)return retry('The change left the wrong set of accounts.',...hints)
      const shapes=targets.filter(t=>t.width===result.width)
      if(!shapes.length)return retry('The columns don’t match the question.','Which details should appear in each result row?',...hints)
      if(!result.rows.length)return retry('Your query missed all matching rows.',...hints)
      if(shapes.every(t=>t.rows.length&&t.rows.every(r=>r.every(v=>typeof v==='string')))&&result.rows.every(r=>r.every(v=>typeof v==='number'))){
        return retry('Your result contains numbers where text was expected.','What should each row tell you about the matching records?',...hints)
      }
      if(shapes.every(t=>t.rows.length<result.rows.length)){
        if(new Set(result.rows.map(rowKey)).size<result.rows.length)return retry('Your result includes repeated rows.',...hints)
        return retry('Your result includes extra rows.',...hints)
      }
      if(shapes.every(t=>t.rows.length>result.rows.length))return retry('Some matching rows are missing.',...hints)
      return retry('The row count fits, but the values differ.',...hints)
    }finally{db.close()}
  }
  return {status:'pass',message:'Correct on both datasets.',hints:[]}
}
