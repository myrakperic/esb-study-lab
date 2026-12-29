const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(root,'app.js'),'utf8');
const shuffle=app.slice(app.indexOf('function shuffled('),app.indexOf('async function startTest('));
const code=shuffle+'\n'+fs.readFileSync(path.join(root,'v2-content.js'),'utf8')+'\n'+app.split('const STORAGE_KEY')[0]+'\nthis.data={DOMAINS,TESTS,FLASHCARDS,V2_COURSE,buildFullLengthQuestions};';
const ctx={};vm.createContext(ctx);vm.runInContext(code,ctx);const d=ctx.data;
assert.equal(d.DOMAINS.length,4);assert.equal(d.V2_COURSE.length,8);
const domains=new Set(d.DOMAINS.map(x=>x.id));
for(const w of d.V2_COURSE){assert.equal(w.lessons.length,4);assert.equal(w.questions.length,40);for(const q of w.questions){assert(domains.has(q.domain));assert(q.choices.includes(q.answer));assert.equal(new Set(q.choices).size,4);assert(q.prompt.length<=120);assert(q.choices.every(x=>x.length<=75));}}
for(const t of d.TESTS)for(const q of t.questions){assert(domains.has(q.domain),q.prompt);if(q.choices)assert(q.choices.includes(q.answer));}
for(let n=0;n<50;n++){const qs=d.buildFullLengthQuestions();assert.equal(qs.length,45);assert.equal(new Set(qs.map(q=>q.prompt)).size,45);for(const [domain,count]of Object.entries({concepts:12,marketing:12,production:10,finance:11}))assert.equal(qs.filter(q=>q.domain===domain).length,count);assert(qs.every(q=>q.choices&&!q.unscored));}
assert(d.FLASHCARDS.length>72);assert(d.FLASHCARDS.every(c=>domains.has(c[0])));
for(const term of ['Lean canvas','Prototype','Quality criterion','Fulfillment service','ROI','Compensation'])assert(d.FLASHCARDS.some(c=>c[1]===term),term);
console.log(JSON.stringify({domains:d.DOMAINS.length,lessons:32,weeklyQuestions:320,practiceTests:d.TESTS.length,flashcards:d.FLASHCARDS.length,simulationTrials:50}));
