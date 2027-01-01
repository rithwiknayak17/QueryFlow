import test from 'node:test'
import assert from 'node:assert/strict'
import init from 'sql.js'
import {generatePractice,installPractice} from '../src/practice.ts'
import {bankExample} from '../src/bankExample.ts'
import {catalog,execute} from '../src/engine.ts'

const SQL=await init()
function load(raw) {
  const db=new SQL.Database()
  const practice=generatePractice(raw)
  installPractice(db,practice)
  assert.deepEqual(db.exec('PRAGMA foreign_key_check'),[])
  return {db,practice}
}

test('wrapped schema, copied line breaks, adjacent tables and unspaced numbering',()=>{
  const raw=bankExample.replace('Customer_address, ','Customer_address,\n')
    .replace('phone)\nLOAN','phone) LOAN')
    .replace('may be one of','may be of following')
    .replace('an account at a “','oneaccountatthe“')
    .replace(/(\d\.) /g,'$1').replaceAll('\n','\\\n')
  const {db,practice}=load(raw)
  assert.equal(practice.tasks.length,5)
  assert.deepEqual(catalog(db).map(t=>[t.name,t.cols.length,t.count]),[
    ['BRANCH',4,6],['ACCOUNT',5,10],['CUSTOMER',5,8],['LOAN',4,10]
  ])
  const [branches,accounts,customers,loans]=practice.relations
  assert.deepEqual(accounts.fields.filter(f=>f.reference).map(f=>f.reference.table),['BRANCH','CUSTOMER'])
  assert.deepEqual([...new Set(accounts.rows.map(r=>r[2]))],['Savings','Recurrent','Fixed Deposit'])
  assert.equal(customers.fields[4].type,'TEXT')
  assert.equal(branches.rows.filter(r=>r[2]==='Mangaluru').length,2)
  assert.equal(new Set(branches.rows.map(r=>r[3])).size,branches.rows.length)
  assert.ok(loans.rows.some(r=>r[2]===500000))
  assert.ok(loans.rows.some(r=>r[2]>500000))
  assert.ok(loans.rows.some(r=>r[2]<500000))
  assert.throws(()=>db.run('UPDATE ACCOUNT SET Branch_id=999'),/FOREIGN KEY/)
  db.close()
})
test('practice generation is repeatable and supports a changed city',()=>{
  const input=bankExample.replace('Mangaluru','Kochi')
  const parsed=generatePractice(input)
  assert.deepEqual(parsed,generatePractice(input))
  assert.equal(parsed.relations[0].rows[0][2],'Kochi')
  assert.match(parsed.notes[0],/Kochi/)
})
test('other schemas preserve identifier case, key types, sizes and foreign keys',()=>{
  const {practice,db}=load('Grades(Student_ID, Subject, Marks) Students(Student_ID VARCHAR(10) PK, Name TEXT, GPA decimal(4,2))\n1) Find marks above 75.\n2) Count students.')
  assert.deepEqual(practice.tasks,['Find marks above 75.','Count students.'])
  assert.equal(practice.relations[0].fields[0].type,'TEXT')
  assert.equal(practice.relations[1].fields[2].type,'REAL')
  assert.equal(execute(db,'SELECT * FROM Students JOIN Grades USING (Student_ID)').steps.at(-1).data.count,10)
  db.close()
})
test('handles a standalone schema and unnumbered question',()=>{
  assert.deepEqual(generatePractice('EMP(Eid,Name,Salary)').tasks,[])
  const {db,practice}=load('EMP(Eid,Name,Salary)\nFind employees with salary above 60000.')
  assert.equal(practice.tasks.length,1)
  assert.equal(practice.relations[0].fields[2].type,'INTEGER')
  db.close()
})
test('links two foreign keys even with the junction listed first',()=>{
  const {db,practice}=load('Enrollment(student_id, course_id) Student(id, name) Course(id, title)\n1. Find students taking a course (include names).')
  assert.deepEqual(practice.relations[0].fields.map(f=>f.reference.table),['Student','Course'])
  assert.equal(execute(db,'SELECT * FROM Enrollment e JOIN Student s ON e.student_id=s.id JOIN Course c ON e.course_id=c.id').steps.at(-1).data.count,10)
  db.close()
})
test('invalid definitions produce feedback, never silently execute pasted SQL',()=>{
  for(const raw of ['','Show all employees','BROKEN(ID, NAME','T(id, ID)','A(id) a(x)','T(x, y; DELETE FROM z)','sqlite_master(id)']){
    assert.throws(()=>generatePractice(raw))
  }
  const {db}=load('Projects(Id, Title)\nWrite SQL queries to\n1. DROP TABLE Projects;')
  assert.equal(catalog(db)[0].name,'Projects')
  db.close()
})
