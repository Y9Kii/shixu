import test from 'node:test';
import assert from 'node:assert/strict';
import {inspect} from './review.mjs';

const box=(x,y,text)=>({text,poly:[[x,y],[x+40,y],[x+40,y+12],[x,y+12]]});
function table(){
  const rows=['energy','protein','fat','carbs'].map((fieldId,i)=>({
    fieldId,value:String(i),unit:i?'克':'千焦',valueRaw:i+(i?'克':'千焦'),
    evidence:{selectedValueBox:box(110,i*20,i+(i?'克':'千焦'))}
  }));
  return {status:'single-table-candidate',basis:{kind:'per100g',amount:'100',unit:'克',raw:'每100克'},
    rows,evidence:{basisBoxes:[box(110,-20,'每100克')]}};
}
const fields=t=>inspect({candidates:t}).columns[0].fields;
test('zero remains zero, missing stays unknown and a warning never prefills',()=>{
  const t=table();
  t.rows[1].warning='待核对';
  const f=fields(t);
  assert.equal(f.energy.fill.value,'0');
  assert.equal(f.protein.fill,undefined);
  assert.equal(f.protein.choices.length,1);
  assert.equal(f.fiber.fill,undefined);
  assert.equal(f.carbs.fill.value,'3');
});
test('refusal never salvages rows, inconsistent units do not pass',()=>{
  const t=table();
  t.rows[1].unit='mg';
  assert.equal(fields(t).protein.fill,undefined);
  t.status='retake-multiple-tables';
  assert.equal(inspect({candidates:t}).columns,undefined);
  t.status='single-table-candidate';
  t.basis.unit='ml';
  assert.equal(inspect({candidates:t}).columns,undefined);
});
test('g/9 requires same row, isolated gram peers, no guesses from percentages',()=>{
  const t=table();
  const v=box(110,20,'3.69');
  t.rows[1]={fieldId:'protein',name:'蛋白质',value:null,unit:null,evidence:{
    labelBox:box(0,20,'蛋白质'),reason:'no-compatible-value',candidates:[{valueBox:v}]
  }};
  const f=fields(t).protein;
  assert.equal(f.fill,undefined);
  assert.deepEqual(f.choices.map(c=>c.value),['3.6']);
  v.text='3.69%';
  assert.equal(fields(t).protein.choices.length,0);
  v.text='3.69';
  t.rows[3].warning='低分';
  assert.equal(fields(t).protein.choices.length,0);
  t.rows[3].warning=null;
  v.poly=box(240,20,'').poly;
  assert.equal(fields(t).protein.choices.length,0);
  v.poly=box(110,60,'').poly;
  assert.equal(fields(t).protein.choices.length,0);
});
test('ambiguous and switched columns fail closed, misplaced value stays out',()=>{
  const t=table();
  t.secondColumn=table();
  t.secondColumn.basis={kind:'perServing',amount:'25',unit:'g',raw:'每份25g'};
  assert(!inspect({candidates:t}).columns);
  t.evidence.basisBoxes.push(box(210,-20,'每份25g'));
  const [a,b]=inspect({candidates:t}).columns;
  assert.equal(a.fields.energy.fill.value,'0');
  assert.equal(b.fields.energy.fill,undefined);
  t.evidence.basisBoxes[0].text='每份25g';
  assert(!inspect({candidates:t}).columns);
});
