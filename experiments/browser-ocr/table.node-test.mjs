import test from 'node:test';import assert from 'node:assert/strict';
import {tableCandidates,suggestRegion} from './table.mjs';
const item=(text,x,y,score=.99)=>({text,score,poly:[[x,y],[x+70,y],[x+70,y+20],[x,y+20]]});
test('pairs rows by coordinates rather than OCR reading order and excludes NRV',()=>{const r=tableCandidates([item('6%',240,40),item('471千焦',120,40),item('能量',10,40),item('每100克',120,10)]);assert.equal(r.basis.kind,'per100g');assert.equal(r.rows[0].value,'471');assert.equal(r.rows[0].unit,'千焦');});
test('keeps zero and per-serving volume without inferring intake',()=>{const r=tableCandidates([item('每份(15毫升)',10,10),item('脂肪',10,40),item('0克',120,40)]);assert.equal(r.basis.kind,'perServing');assert.equal(r.basis.amount,'15');assert.equal(r.rows[0].value,'0');assert.equal(r.consumedAmount,null);});
test('unknown and ambiguous rows remain unfilled',()=>{const r=tableCandidates([item('蛋白质',10,40),item('6%',240,40)]);assert.equal(r.rows[0].value,null);const a=tableCandidates([item('脂肪',10,40),item('1克',120,40),item('2克',210,40)]);assert.equal(a.rows[0].value,null);});
test('region requires a heading and nutrient anchors; no generic full-image pretend detection',()=>{assert.equal(suggestRegion([item('广告',0,0)],1000,1000),null);});

test('adjacent rows do not make a correctly aligned value ambiguous',()=>{const r=tableCandidates([item('蛋白质',10,40),item('19.7克',120,36),item('1.2克',120,58)]);assert.equal(r.rows[0].value,'19.7');});
test('grams and sodium milligrams cannot cross-match; prose is not a field',()=>{const r=tableCandidates([item('糖',10,40),item('58mg',120,40),item('维生素C日需量参考GB28050',10,80)]);assert.equal(r.rows.length,1);assert.equal(r.rows[0].value,null);});
