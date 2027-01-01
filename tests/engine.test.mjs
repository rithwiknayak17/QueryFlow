import test from 'node:test'
import assert from 'node:assert/strict'
import init from 'sql.js'
import {execute,catalog} from '../src/engine.ts'
import {seed,examples} from '../src/examples.ts'
const SQL=await init()
const setup=()=>new SQL.Database().run(seed)
test('shows exact integer values beyond JavaScript safe precision',()=>{
  const db=setup()
  assert.deepEqual(execute(db,'SELECT 9223372036854775807').steps.at(-1).data.rows,[['9223372036854775807']])
  db.close()
})
test('tracks mutations once and preserves RETURNING',()=>{
  const db=setup()
  const edit=execute(db,'UPDATE orders SET amount=amount+10 WHERE id=1 RETURNING amount')
  assert.deepEqual(edit.steps.map(s=>s.op),['BEFORE','UPDATE','RESULT'])
  assert.equal(edit.steps[0].data.rows[0][2],250)
  assert.equal(edit.steps[1].data.rows[0][2],260)
  assert.deepEqual(edit.steps[2].data.rows,[[260]])
  const remove=execute(db,"DELETE FROM orders WHERE status='Paid'")
  assert.equal(remove.steps[1].data.count,3)
  assert.deepEqual(remove.steps[2].data.rows,[[5]])
  const add=execute(db,'INSERT INTO "orders" (customer) VALUES (\'New\')')
  assert.equal(add.steps[1].data.count,4)
  db.close()
})
test('filter, group, having, project, order',()=>{
  const db=setup()
  const {steps}=execute(db,examples[0][1])
  assert.deepEqual(steps.map(s=>[s.op,s.data.count]),[['FROM',8],['WHERE',5],['GROUP BY',4],['HAVING',3],['SELECT',3],['ORDER BY',3]])
  assert.deepEqual(steps[2].data.rows,[['Alice',250,1],['Bob',210,1],['Carol',470,2],['Dave',175,1]])
  assert.deepEqual(steps.at(-1).data.rows,[['Carol',470],['Alice',250],['Bob',210]])
  db.close()
})
for(const [name,text] of examples.concat([
 ['empty','SELECT * FROM orders WHERE amount IS NULL'],
 ['comments',"-- where\nSELECT ' FROM ', (SELECT 45) AS n FROM orders /*JOIN*/ WHERE 1 LIMIT 2;"],
 ['compound','SELECT city FROM customers UNION SELECT customer FROM orders'],
 ['recursive','WITH RECURSIVE seq(n) AS (VALUES(1) UNION ALL SELECT n+1 FROM seq WHERE n<5) SELECT n FROM seq'],
 ['numeric','SELECT 1+amount FROM orders ORDER BY 1 DESC LIMIT 1 OFFSET 1'],
 ['distinct with group','SELECT DISTINCT COUNT(*) FROM orders GROUP BY customer ORDER BY 1'],
 ['quoted','SELECT customer AS "order by" FROM orders ORDER BY "order by"'],
 ['join with null','SELECT c.name, o.status FROM customers c LEFT JOIN orders o ON c.name = o.customer WHERE o.id IS NULL']
])){
  test(name,()=>{
    const db=setup()
    const result=execute(db,text)
    if(examples.some(e=>e[0]===name))assert.notEqual(result.steps[0].op,'PLAN')
    const expected=db.exec(text)[0]
    assert.deepEqual(result.steps.at(-1).data.rows,expected?.values??[])
    if(expected)assert.deepEqual(result.steps.at(-1).data.cols,expected.columns)
    db.close()
  })
}
test('scripts and data edits',()=>{
  const db=setup()
  const run=execute(db,"CREATE TABLE t(k INTEGER); INSERT INTO t VALUES (3); SELECT * FROM t;")
  assert.equal(run.statements,3)
  assert.equal(run.readOnly,false)
  assert.deepEqual(run.steps.at(-1).data.rows,[[3]])
  assert.equal(catalog(db).at(-1).count,1)
  assert.throws(()=>execute(db,'select missing from t'))
  db.close()
})
