import init from 'sql.js'
import wasm from 'sql.js/dist/sql-wasm.wasm?url'
import {catalog,execute,type Edit} from './engine'
import {seed} from './examples'

const engine=init({locateFile:()=>wasm})
let snapshot:Uint8Array|undefined
async function persist(bytes?:Uint8Array){
  return new Promise<Uint8Array|undefined>((resolve,reject)=>{
    const req=indexedDB.open('queryflow-workspace',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('db')
    req.onerror=()=>reject(req.error)
    req.onsuccess=()=>{
      const db=req.result
      const tx=db.transaction('db',bytes?'readwrite':'readonly')
      const object=tx.objectStore('db')
      const q=bytes?object.put(bytes,'current'):object.get('current')
      tx.oncomplete=()=>{db.close();resolve(q.result as Uint8Array)}
      tx.onabort=()=>{db.close();reject(tx.error)}
    }
  })
}
self.onmessage=async ({data}:{data:{sql?:string,edits?:Edit[],reset?:boolean}})=>{
  try{
    const SQL=await engine
    let storageError=false
    if(!snapshot) snapshot=await persist().catch(()=>{storageError=true;return undefined})
    const fresh=data.reset||!snapshot
    const db=new SQL.Database(fresh?undefined:snapshot)
    try{
      if(fresh)db.run(seed)
      db.run('PRAGMA foreign_keys = ON')
      if(data.edits)for(const edit of data.edits) db.run(edit.sql,edit.params)
      const run=data.sql!==undefined?execute(db,data.sql):undefined
      const tables=catalog(db)
      if(fresh||data.edits||!run?.readOnly){
        // Export closes the connection, so reject an unfinished transaction first.
        try{db.run('BEGIN; COMMIT;')}catch{throw Error('Finish the transaction with COMMIT or ROLLBACK in the same run.')}
        snapshot=db.export()
        await persist(snapshot).catch(()=>{storageError=true})
      }
      self.postMessage({run,tables,storageError})
    }finally{db.close()}
  }catch(e){
    // A failed script never replaces the saved snapshot. Show the original schema.
    let tables
    if(snapshot){
      const SQL=await engine,db=new SQL.Database(snapshot)
      try{tables=catalog(db)}catch{/* keep the original SQL error */}finally{db.close()}
    }
    self.postMessage({tables,error:e instanceof Error?e.message:String(e)})
  }
}
