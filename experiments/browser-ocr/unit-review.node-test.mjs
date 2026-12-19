import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewUnitToken} from './unit-review.mjs';

test('unitless 12.59 cannot choose between a g substitution and a missing unit',()=>{
 const result=reviewUnitToken({text:'12.59',allowedUnits:['g'],source:{index:7,score:.99,poly:[[0,0],[100,0],[100,20],[0,20]]}});
 assert.equal(result.status,'needs-review');assert.equal(result.candidateText,null);assert.equal(result.changed,false);
 assert.deepEqual(result.hypotheses.map(h=>h.text),['12.59g','12.5g']);
 assert.equal(result.original.text,'12.59');assert.equal(result.original.source.index,7);
});

test('real nines, zero, professional units and literal precision are preserved',()=>{
 for(const [text,allowedUnits] of [['12.59g',['g']],['99g',['g']],['9.99 mg',['mg']],['0.00g',['g']],['19.90μg',['ug']],['999kJ',['kj']],['99.99克（g）',['g']]]){
  const result=reviewUnitToken({text,allowedUnits});assert.equal(result.status,'unchanged',text);assert.equal(result.candidateText,text);assert.equal(result.changed,false);
 }
});

test('units from other rows or a high line score cannot justify changing a digit',()=>{
 const secondary=[{text:'12.5g',score:.999,method:'local-padding'}];
 const input={text:'12.59',allowedUnits:['g'],peerUnits:['g','g','mg'],secondary,source:{score:.999}};
 const result=reviewUnitToken(input);
 assert.equal(result.candidateText,null);assert.equal(result.status,'needs-review');
 assert.deepEqual(result.evidence.secondary,secondary);assert.equal(result.evidence.matchingPeerUnitCount,2);
 assert.equal(input.text,'12.59');assert.equal(result.original.text,'12.59');
});

test('unknown unit policy, percentages and incompatible units cannot produce gram candidates',()=>{
 for(const input of [{text:'12.59',allowedUnits:[]},{text:'9%',allowedUnits:['g']},{text:'9mg',allowedUnits:['g']},{text:'12.5m9',allowedUnits:['mg']}]){
  const result=reviewUnitToken(input);assert.equal(result.candidateText,null);assert.deepEqual(result.hypotheses,[]);assert.equal(result.changed,false);
 }
});

test('secondary disagreement blocks an otherwise explicit candidate without rewriting its source',()=>{
 const result=reviewUnitToken({text:'19g',allowedUnits:['g'],secondary:[{text:'1g',score:.99,method:'local'}]});
 assert.equal(result.status,'needs-review');assert.equal(result.candidateText,null);assert.equal(result.original.text,'19g');
});

test('a syntactically valid wrong number remains an explicit limitation, not a claimed repair',()=>{
 const result=reviewUnitToken({text:'479g',allowedUnits:['g']});
 assert.equal(result.candidateText,'479g');assert.equal(result.changed,false);assert.equal(result.requiresConfirmation,true);
});
