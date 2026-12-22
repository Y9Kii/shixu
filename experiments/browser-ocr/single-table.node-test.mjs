import test from 'node:test';
import assert from 'node:assert/strict';
import {singleTableCandidates,acceptPhotoSelection} from './single-table.mjs';

const box=(text,x,y,w=90)=>({text,score:.99,poly:[[x,y],[x+w,y],[x+w,y+20],[x,y+20]]});
const table=(x=0,y=0)=>[box('营养成分表',x,y),box('每100克',x+130,y+30),box('能量',x,y+65),box('999kJ',x+130,y+65),box('蛋白质',x,y+100),box('19.9g',x+130,y+100),box('脂肪',x,y+135),box('2.0g',x+130,y+135),box('碳水化合物',x,y+170),box('12.59',x+130,y+170),box('钠',x,y+205),box('519mg',x+130,y+205)];
test('one table exposes only five core fields, preserving true 9 and missing fiber',()=>{
  const result=singleTableCandidates(table());
  assert.equal(result.status,'single-table-candidate');
  assert.deepEqual(result.rows.map(r=>r.fieldId),['energy','protein','fat','carbs','fiber']);
  assert.equal(result.rows[0].value,'999');assert.equal(result.rows[1].value,'19.9');
  assert.equal(result.rows[3].value,null);assert.equal(result.rows[4].value,null);
  assert.equal(result.rows[4].evidence.reason,'missing-label');
});
test('stacked and side-by-side multiple tables yield no adopted numeric rows',()=>{
  for(const [x,y] of [[0,400],[650,0]]){
    const r=singleTableCandidates([...table(),...table(x,y)]);
    assert.equal(r.status,'retake-multiple-tables');assert.deepEqual(r.rows,[]);
    assert.equal(r.basis.kind,'unknown');assert.ok(r.evidence.basisBoxes.length===2);
  }
});
test('repeated spatially separate core rows block even when second header is missed',()=>{
  const r=singleTableCandidates([...table(),box('蛋白质',650,100),box('29.9g',780,100)]);
  assert.equal(r.status,'retake-multiple-tables');assert.deepEqual(r.rows,[]);
});
test('overlapping duplicate OCR boxes are one piece of evidence',()=>{
  const r=singleTableCandidates([...table(),box('每100克',131,31),box('蛋白质',1,101)]);
  assert.equal(r.status,'single-table-candidate');assert.equal(r.rows[1].value,'19.9');
  assert.equal(r.evidence.duplicateIndexes.length,2);
});
test('missing basis, missing anchors and malformed coordinates cannot produce values',()=>{
  for(const items of [table().filter(i=>!i.text.startsWith('每')), [box('每100克',10,10)], [{text:'每100克',score:.99,poly:[]}]] ){
    const r=singleTableCandidates(items);assert.equal(r.status,'retake-uncertain-table');assert.deepEqual(r.rows,[]);
  }
});
test('additional nutrients do not add visible rows or falsely count as a second table',()=>{
  const r=singleTableCandidates([...table(),box('饱和脂肪',0,240),box('1.9g',130,240),box('维生素E',0,280),box('4.80mg α-TE',130,280)]);
  assert.equal(r.status,'single-table-candidate');assert.equal(r.rows.length,5);
});
test('two titles alone block instead of choosing the first table',()=>{
  assert.equal(singleTableCandidates([...table(),box('营养成分表',0,400)]).status,'retake-multiple-tables');
});
test('one visible core label with a table title and explicit basis preserves a partial candidate',()=>{
  const r=singleTableCandidates([box('营养成分表',0,0),box('每份（15毫升）',130,30),box('碳水化合物',0,65),box('1.5克',130,65)]);
  assert.equal(r.status,'single-table-candidate');assert.equal(r.rows[3].value,'1.5');
  assert.equal(r.rows.filter(row=>row.value===null).length,4);
  assert.equal(singleTableCandidates([box('每100克',130,30),box('碳水化合物',0,65),box('1.5克',130,65)]).status,'retake-uncertain-table');
});
test('photo selection accepts exactly one image without silently picking the first',()=>{
  assert.equal(acceptPhotoSelection([{name:'one.jpg'}]),true);
  assert.equal(acceptPhotoSelection([]),false);assert.equal(acceptPhotoSelection([{},{}]),false);
});
test('parser-recognizable prefixed labels cannot evade multiple-table guards and mix tables',()=>{
  const first=[box('营养成分表',0,0),box('每100克',130,30),box('能量',0,65),box('999kJ',130,65),box('蛋白质',0,100),box('19.9g',130,100)];
  for(const prefix of ['-','—','一']){
    const r=singleTableCandidates([...first,box(prefix+'能量',650,400),box('100kJ',780,400),box(prefix+'脂肪',650,450),box('88g',780,450)]);
    assert.equal(r.status,'retake-multiple-tables');assert.deepEqual(r.rows,[]);
  }
});
test('zero-area polygons cannot establish trustworthy table evidence',()=>{
  const items=table().map(i=>({...i,poly:[[0,0],[0,0],[0,0],[0,0]]}));
  const r=singleTableCandidates(items);assert.equal(r.status,'retake-uncertain-table');assert.deepEqual(r.rows,[]);
});

test('explicit serving declaration preserves OCR evidence and requires a unique positive quantity',()=>{
  for(const [text,amount,unit] of [['每份： 28 克（1袋）','28','克'],['每份:0.5mL','0.5','mL']]){
    const raw=table();
    raw[1].text=text;
    const r=singleTableCandidates(raw);
    assert.equal(r.status,'single-table-candidate');
    assert.equal(r.basis.kind,'perServing');
    assert.equal(r.basis.amount,amount);
    assert.equal(r.basis.unit,unit);
    assert.equal(r.evidence.basisBoxes[0].text,text);
    assert.equal(r.rows[1].value,'19.9');
  }
  for(const text of ['每份','每份：','每份:0.00g','每份:10','每份:9%','每份:8克或9克','建议每份:20g','每份:2g(3g)']){
    const raw=table();
    raw[1].text=text;
    assert.equal(singleTableCandidates(raw).rows.length,0,text);
  }
  const both=[...table(),box('每份：20克',300,30)];
  assert.equal(singleTableCandidates(both).status,'retake-multiple-tables');
});

test('a trailing package-count note keeps its raw index and does not become a second column',()=>{
  const note=box('每份25克，约3块，本包装含4份。',0,250,350);
  const raw=[note,...table()];
  const r=singleTableCandidates(raw);
  assert.equal(r.status,'single-table-candidate');
  assert.equal(r.basis.kind,'per100g');
  assert.equal(r.evidence.packageFootnote.index,0);
  assert.equal(r.evidence.packageFootnote.text,note.text);
  assert.equal(r.rows[0].evidence.selectedValueBox.index,4);
  assert.equal(raw.length,13);
  const drink=table();
  drink[1].text='每100毫升';
  const liquid=singleTableCandidates([...drink,box('每份50mL，本包装约含4份。NRV=营养素参考值',0,250)]);
  assert.equal(liquid.basis.kind,'per100ml');
});

test('reject ambiguous second bases even when a serving note is present',()=>{
  const note=box('每份25克，本包装含4份。',0,250);
  for(const raw of [
    [...table(),box('每份25克',0,250)],
    [...table(),box(note.text,300,30)],
    [...table(),note,box('项目',0,290)],
    [...table(),note,box('营养成分表',400,0)],
    [...table(),note,box('能量',400,65)],
    [...table(),note,box('每100毫升',300,30)],
    [...table(),{...note,text:note.text+'每100毫升'}],
    [...table().slice(1),note],
    [...table().filter(i=>i.text!=='脂肪'),note],
  ]){
    const r=singleTableCandidates(raw);
    assert.equal(r.status,'retake-multiple-tables');
    assert.equal(r.rows.length,0);
  }
});
