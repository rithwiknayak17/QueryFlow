import init from 'sql.js'
import wasm from 'sql.js/dist/sql-wasm.wasm?url'
import {catalog,execute,type Edit} from './engine'
import {seed} from './examples'
import {generatePractice,installPractice} from './practice'
import {checkAnswer} from './checker'

const engine=init({locateFile:()=>wasm})
type Snapshot={bytes:Uint8Array,question?:string,id?:string}
type Slot='current'|'practice'
const snapshots:Partial<Record<Slot,Snapshot>>={}
async function persist(slot:Slot,value?:Snapshot){
  return new Promise<Snapshot|undefined>((resolve,reject)=>{
    const req=indexedDB.open('queryflow-workspace',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('db')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const db=req.result
      const tx=db.transaction('db',value?'readwrite':'readonly')
      const object=tx.objectStore('db')
      // Keep the existing database format for the main workspace.
      const q=value?object.put(slot==='current'?value.bytes:value,slot):object.get(slot)
      tx.oncomplete=()=>{
        db.close()
        resolve(value??(q.result instanceof Uint8Array?{bytes:q.result}:q.result))
      }
      tx.onabort=()=>{db.close();reject(tx.error)}
    }
  })
}
self.onmessage=async ({data}:{data:{sql?:string,edits?:Edit[],reset?:boolean,practice?:boolean,question?:string,check?:{question:string,index:number,sql:string}}})=>{
  const slot:Slot=data.practice?'practice':'current'
  try{
    const SQL=await engine
    if(data.check){
      const {question,index,sql}=data.check
      self.postMessage({feedback:checkAnswer(SQL,question,index,sql)})
      return
    }
    let storageError=false
    const snapshot=snapshots[slot]??=await persist(slot).catch(()=>{storageError=true;return undefined})
    const question=data.question??snapshot?.question
    if(data.practice&&!question)throw Error('No saved practice database. Paste a question to start.')
    const fresh=data.reset||!snapshot||data.question!==undefined
    const id=data.question!==undefined?crypto.randomUUID():snapshot?.id
    const db=new SQL.Database(fresh?undefined:snapshot?.bytes)
    try{
      if(fresh){
        if(question)installPractice(db,generatePractice(question))
        else db.run(seed)
      }
      db.run('PRAGMA foreign_keys = ON')
      if(data.edits)for(const edit of data.edits) db.run(edit.sql,edit.params)
      const run=data.sql!==undefined?execute(db,data.sql):undefined
      const tables=catalog(db)
      if(fresh||data.edits||(run&&!run.readOnly)){
        // Export closes the connection, so reject an unfinished transaction first.
        try{db.run('BEGIN; COMMIT;')}catch{throw Error('Finish the transaction with COMMIT or ROLLBACK in the same run.')}
        const next={bytes:db.export(),question,id}
        await persist(slot,next).catch(()=>{storageError=true})
        snapshots[slot]=next
      }
      self.postMessage({run,tables,storageError,question,id})
    }finally{db.close()}
  }catch(e){
    if(data.check){
      self.postMessage({error:'Could not build the test data for this question.'})
      return
    }
    // A failed script never replaces the saved snapshot. Show the original schema.
    let tables
    const snapshot=snapshots[slot]
    if(snapshot){
      const SQL=await engine,db=new SQL.Database(snapshot.bytes)
      try{tables=catalog(db)}catch{/* keep the original SQL error */}finally{db.close()}
    }
    self.postMessage({tables,error:e instanceof Error?e.message:String(e)})
  }
}
