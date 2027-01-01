import test from 'node:test'
import assert from 'node:assert/strict'
import init from 'sql.js'
import {checkAnswer} from '../src/checker.ts'
import {bankExample} from '../src/bankExample.ts'

const SQL=await init()
const original=bankExample.split('Write SQL')[0]+[
  'Write SQL queries to',
  '1.Find all the Customers who have atleast oneaccountatthe“Mangaluru” branch.',
  '2.Find names of the depositors who have deposited highest amount among all the',
  'customers.',
  '3.Retrieve the Customer name and loan amount of a customer who borrowed a',
  'loan more than 5,00,000.',
  '4.Retrieve the details of bank branch with maximum and minimum assets',
  'among the various branches.',
  '5.Demonstrate how you delete all account tuples at every branch located in',
  'a specific city.'
].join('\\\n')
const check=(i,sql,sheet=bankExample)=>checkAnswer(SQL,sheet,i-1,sql)
const membership="FROM CUSTOMER c JOIN ACCOUNT a USING(Customer_id) JOIN BRANCH b USING(Branch_id) WHERE b.Branch_name='Mangaluru'"
const top='SELECT Customer_name FROM CUSTOMER JOIN ACCOUNT USING(Customer_id) WHERE Account_Balance=(SELECT max(Account_Balance) FROM ACCOUNT)'
const pairs='SELECT Amount AS total, Customer_name AS person FROM LOAN JOIN CUSTOMER USING(Customer_id) WHERE Amount > 500000'
const ends='SELECT * FROM BRANCH WHERE Assets IN (SELECT max(Assets) FROM BRANCH UNION SELECT min(Assets) FROM BRANCH)'
const remove="DELETE FROM ACCOUNT WHERE Branch_id IN (SELECT Branch_id FROM BRANCH WHERE Branch_name='Mangaluru')"

test('both bank wordings accept equivalent results on independent databases',()=>{
  for(const sheet of [bankExample,original]){
    for(const [i,sql] of ['SELECT DISTINCT c.Customer_id,c.Customer_name '+membership,top,pairs,ends,remove].entries()){
      const result=check(i+1,sql,sheet)
      assert.equal(result.status,'pass','task '+(i+1)+' '+result.message)
    }
  }
  assert.equal(check(1,'-- ok\nSELECT DISTINCT c.* '+membership+' ORDER BY 1 DESC;').status,'pass')
  assert.equal(check(1,'SELECT DISTINCT Customer_name '+membership).status,'pass')
  assert.equal(check(1,'SELECT DISTINCT Customer_name '+membership.replace('Mangaluru','Kochi'),bankExample.replace('Mangaluru','Kochi')).status,'pass')
})

test('feedback preserves multiplicity, detects missing and extra rows, and contains no solution or result',()=>{
  const repeated=check(1,'SELECT Customer_name '+membership)
  assert.match(repeated.message,/repeated/)
  assert.ok(repeated.hints.length>=2)
  assert.doesNotMatch(JSON.stringify(repeated),/\b(SELECT|JOIN|DISTINCT|WHERE|Mangaluru|Asha|301)\b/i)
  assert.match(check(3,pairs.replace('>','>=')).message,/extra/)
  assert.match(check(3,pairs+' LIMIT 1').message,/missing/)
  assert.match(check(4,'SELECT MIN(Assets),MAX(Assets) FROM BRANCH').message,/columns/)
  assert.equal(check(3,pairs.replace('Customer_name','(SELECT Customer_name FROM CUSTOMER LIMIT 1)')).status,'retry')
})

test('alternate cases catch hardcoded IDs, boundary errors and missed ties',()=>{
  for(const [n,sql] of [
    [1,'SELECT DISTINCT Customer_name '+membership.replace("b.Branch_name='Mangaluru'",'b.Branch_id IN (101,104)')],
    [1,'SELECT DISTINCT Customer_name '+membership.replace('ACCOUNT','LOAN')],
    [2,top+' LIMIT 1'],[3,pairs.replace('500000','500001')],[4,ends+' LIMIT 2'],
    [5,'DELETE FROM ACCOUNT WHERE Branch_id IN (101,104)']
  ])assert.match(check(n,sql).message,/second set/)
})

test('deletion checks compare remaining data and accept any consistent target city',()=>{
  assert.equal(check(5,remove.replace('Mangaluru','Mysuru')).status,'pass')
  assert.equal(check(5,'WITH doomed AS (SELECT Branch_id FROM BRANCH WHERE Branch_name=\'Udupi\') DELETE FROM ACCOUNT WHERE Branch_id IN doomed').status,'pass')
  for(const sql of ['DELETE FROM ACCOUNT','DELETE FROM LOAN','DELETE FROM ACCOUNT WHERE 0','SELECT * FROM ACCOUNT',remove+'; SELECT 1',remove.replace(' IN ',' = ')]){
    assert.equal(check(5,sql).status,'retry')
  }
  assert.equal(check(5,remove).status,'pass')
})

test('syntax, schema, write attempts, and multiple statements are handled separately',()=>{
  for(const sql of ['','-- comment','SELECT FROM x','DROP TABLE ACCOUNT',remove,'SELECT 1; SELECT 2','WITH x AS (SELECT 1) DELETE FROM ACCOUNT RETURNING Customer_id']){
    assert.equal(check(1,sql).status,'retry')
  }
  assert.match(check(3,'SELECT nonexistent FROM LOAN').message,/table or column/)
  assert.match(check(3,'SELECT customer_id FROM LOAN JOIN CUSTOMER').message,/more than one/)
})

test('task text determines grading, unknown requirements are never marked correct',()=>{
  const reordered=bankExample.split('Write SQL')[0]+'1. Retrieve the branches with the maximum and minimum assets.\n2. Find customers with at least one account at a "Mangaluru" branch and more than two loans.'
  assert.equal(check(1,ends,reordered).status,'pass')
  assert.equal(check(2,'SELECT DISTINCT Customer_name '+membership,reordered).status,'ungraded')
  assert.equal(check(2,'SELECT no_such_name FROM ACCOUNT',reordered).status,'retry')
})

test('the student examples distinguish missing enrollments and exact vs minimum counts',()=>{
  const sheet='STUDENT(Student_id, Name, Age) COURSE(Course_id, Title) ENROLLMENT(Student_id, Course_id)\n1. Which students are enrolled in more than one course?\n2. Which courses have no students?\n3. Find all students enrolled in two courses.'
  const query='SELECT Student_id FROM ENROLLMENT GROUP BY Student_id HAVING COUNT(*) >= 2'
  assert.equal(check(1,query,sheet).status,'pass')
  assert.equal(check(2,'SELECT Title FROM COURSE WHERE Course_id NOT IN (SELECT Course_id FROM ENROLLMENT)',sheet).status,'pass')
  assert.equal(check(3,query,sheet).status,'retry')
  assert.equal(check(3,query.replace('>=','='),sheet).status,'pass')
})

test('other practice schemas support listing, projection, counting and numeric conditions',()=>{
  const sheet='Student(id, name, age)\n1. Find all students.\n2. Count students.\n3. List names of students with age at least 20.'
  assert.equal(check(1,'SELECT * FROM student',sheet).status,'pass')
  assert.equal(check(2,'SELECT COUNT(id) FROM student',sheet).status,'pass')
  assert.equal(check(2,'SELECT 8',sheet).status,'retry')
  assert.equal(check(3,'SELECT name FROM student WHERE age>=20',sheet).status,'pass')
  assert.equal(check(3,'SELECT name FROM student WHERE age>20',sheet).status,'retry')
  assert.equal(check(1,'SELECT * FROM emp WHERE salary>60000','EMP(Eid,Name,Salary)\nFind employees with salary above 60000.').status,'pass')
})
