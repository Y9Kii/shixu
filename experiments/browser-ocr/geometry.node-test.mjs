import test from 'node:test';import assert from 'node:assert/strict';
import {cropRect,readValue} from './geometry.mjs';
test('crop stays inside image and rejects empty selections',()=>{assert.deepEqual(cropRect({x:-5,y:90,w:120,h:30},1000,500),{x:0,y:450,w:1000,h:50});assert.throws(()=>cropRect({x:100,y:0,w:0,h:10},100,100));});
test('zero, decimals and original energy unit remain explicit',()=>{assert.deepEqual(readValue('0克'),{value:'0',unit:'克'});assert.deepEqual(readValue('15.0毫克'),{value:'15.0',unit:'毫克'});assert.deepEqual(readValue('471千焦'),{value:'471',unit:'千焦'});});
test('NRV and unclear text are not nutrient magnitudes',()=>{assert.equal(readValue('6%'),null);assert.equal(readValue('未知'),null);});
