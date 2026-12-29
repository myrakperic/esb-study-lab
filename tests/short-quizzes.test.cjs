const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..'),app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const c={};vm.createContext(c);vm.runInContext(app.slice(app.indexOf('function shuffled('),app.indexOf('async function startTest('))+'\n'+fs.readFileSync(path.join(root,'v2-content.js'),'utf8')+'\n'+app.split('const STORAGE_KEY')[0]+'\n'+fs.readFileSync(path.join(root,'short-quizzes.js'),'utf8')+'\nthis.tests=TESTS;',c);
const short=c.tests.filter(t=>t.short);assert.equal(short.length,32);assert.equal(new Set(c.tests.map(t=>t.id)).size,c.tests.length);
for(let week=1;week<=8;week++)for(let day=1;day<=4;day++){
 const t=short.find(t=>t.week===week&&t.day===day);assert(t);assert.equal(t.questions.length,5);assert.equal(new Set(t.questions.map(q=>q.prompt)).size,5);assert.equal(t.minutes,8);
 assert(t.questions.every(q=>q.choices.includes(q.answer)));
}
assert(!app.includes('questions: [] } : baseTest'),'Simulations must get a populated question list on start');
console.log('32 daily quizzes verified: 160 selected items, unique IDs, correct keys, simulation-start regression.');
