import test from 'node:test';import assert from 'node:assert/strict';
import {tableCandidates,suggestRegion} from './table.mjs';
const item=(text,x,y,score=.99)=>({text,score,poly:[[x,y],[x+70,y],[x+70,y+20],[x,y+20]]});
test('pairs rows by coordinates rather than OCR reading order and excludes NRV',()=>{const r=tableCandidates([item('6%',240,40),item('471千焦',120,40),item('能量',10,40),item('每100克',120,10)]);assert.equal(r.basis.kind,'per100g');assert.equal(r.rows[0].value,'471');assert.equal(r.rows[0].unit,'千焦');});
test('keeps zero and per-serving volume without inferring intake',()=>{const r=tableCandidates([item('每份(15毫升)',10,10),item('脂肪',10,40),item('0克',120,40)]);assert.equal(r.basis.kind,'perServing');assert.equal(r.basis.amount,'15');assert.equal(r.rows[0].value,'0');assert.equal(r.consumedAmount,null);});
test('unknown and ambiguous rows remain unfilled',()=>{const r=tableCandidates([item('蛋白质',10,40),item('6%',240,40)]);assert.equal(r.rows[0].value,null);const a=tableCandidates([item('脂肪',10,40),item('1克',120,40),item('2克',210,40)]);assert.equal(a.rows[0].value,null);});
test('region requires a heading and nutrient anchors; no generic full-image pretend detection',()=>{assert.equal(suggestRegion([item('广告',0,0)],1000,1000),null);});

test('adjacent rows do not make a correctly aligned value ambiguous',()=>{const r=tableCandidates([item('蛋白质',10,40),item('19.7克',120,36),item('1.2克',120,58)]);assert.equal(r.rows[0].value,'19.7');});
test('grams and sodium milligrams cannot cross-match; prose is not a field',()=>{const r=tableCandidates([item('糖',10,40),item('58mg',120,40),item('维生素C日需量参考GB28050',10,80)]);assert.equal(r.rows.length,1);assert.equal(r.rows[0].value,null);});

const tilted=(text,x,y,slope)=>({text,score:.99,poly:[[x,y],[x+70,y+70*slope],[x+70,y+20+70*slope],[x,y+20]]});
test('tilted rows use perpendicular alignment and expose original box provenance',()=>{
 const r=tableCandidates([tilted('蛋白质',10,40,.08),tilted('2.30g',410,72,.08),tilted('脂肪',10,90,.08),tilted('4.0g',410,122,.08)]);
 assert.deepEqual(r.rows.map(x=>x.value),['2.30','4.0']);
 assert.equal(r.rows[0].evidence.selectedValueBox.index,1);assert.equal(r.rows[1].evidence.selectedValueBox.index,3);
});
test('inconsistent directions and multiple aligned columns remain unfilled with reasons',()=>{
 const r=tableCandidates([tilted('脂肪',10,40,.1),tilted('2g',410,80,-.1)]);
 assert.equal(r.rows[0].value,null);assert.equal(r.rows[0].evidence.candidates[0].reason,'direction-conflict');
 const a=tableCandidates([item('脂肪',10,40),item('2g',120,40),item('3g',220,40)]);
 assert.equal(a.rows[0].value,null);assert.equal(a.rows[0].evidence.reason,'ambiguous-values');
});
test('a value cannot serve two labels even when both printed numbers would match',()=>{
 const r=tableCandidates([item('蛋白质',10,40),item('脂肪',10,48),item('0g',120,44)]);
 assert.deepEqual(r.rows.map(x=>x.value),[null,null]);
 assert.ok(r.rows.every(x=>x.evidence.reason==='shared-value'));
});
test('unitless digits are not corrected into grams and inline values keep their source',()=>{
 const r=tableCandidates([item('蛋白质',10,40),item('6.29',120,40),item('脂肪0.0g',10,90)]);
 assert.equal(r.rows[0].value,null);assert.equal(r.rows[1].value,'0.0');assert.equal(r.rows[1].evidence.selectedValueBox.index,2);
 assert.equal(r.rows[0].evidence.candidates.find(x=>x.valueBox.index===1).reason,'invalid-magnitude');
});
test('a short single-character label uses consistent nearby elongated text directions',()=>{
 const glyph={text:'钠',score:.99,poly:[[10,40],[24,40],[24,60],[10,60]]};
 const r=tableCandidates([glyph,tilted('12mg',410,71.44,.08),tilted('蛋白质',10,100,.08),tilted('2g',410,132,.08),tilted('脂肪',10,150,.08),tilted('3g',410,182,.08)]);
 assert.equal(r.rows[0].value,'12');assert.equal(r.rows[0].evidence.selectedValueBox.index,1);
});
test('consensus cannot override a contradictory elongated value box',()=>{
 const glyph={text:'钠',score:.99,poly:[[10,40],[24,40],[24,60],[10,60]]};
 const r=tableCandidates([glyph,tilted('12mg',410,86.3,-.1),tilted('蛋白质',10,140,.1),tilted('脂肪',10,190,.1),tilted('碳水化合物',10,240,.1)]);
 assert.equal(r.rows[0].value,null);
});
