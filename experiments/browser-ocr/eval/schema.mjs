import {readFileSync} from 'node:fs';

// Only the vocabulary used by the adjacent, versioned schemas is supported.
// This is not a general JSON Schema implementation or a network schema resolver.
export function validate(schema, value, location='$') {
  const fail=reason=>{throw Error(`${location}: ${reason}`);};
  if(schema.anyOf) {
    if(!schema.anyOf.some(option=>{try{validate(option,value,location);return true;}catch{return false;}})) fail('no matching type/pattern');
    return;
  }
  if('const' in schema && value!==schema.const) fail('unexpected constant');
  if(schema.enum && !schema.enum.includes(value)) fail('unexpected enum');
  if(schema.type) {
    const valid=schema.type==='null'?value===null:schema.type==='array'?Array.isArray(value):schema.type==='object'?value!==null&&typeof value==='object'&&!Array.isArray(value):schema.type==='integer'?Number.isInteger(value):schema.type==='number'?typeof value==='number'&&Number.isFinite(value):typeof value===schema.type;
    if(!valid)fail(`expected ${schema.type}`);
  }
  if(typeof value==='string') {
    if(value.length<(schema.minLength??0))fail('string too short');
    if(schema.pattern&&!new RegExp(schema.pattern).test(value))fail('pattern mismatch');
  }
  if(typeof value==='number' && (value<(schema.minimum??-Infinity)||value<=(schema.exclusiveMinimum??-Infinity)))fail('number out of bounds');
  if(Array.isArray(value)) {
    if(value.length<(schema.minItems??0))fail('too few items');
    value.forEach((item,index)=>validate(schema.items,item,`${location}[${index}]`));
  } else if(value!==null&&typeof value==='object') {
    for(const name of schema.required??[])if(!Object.hasOwn(value,name))fail(`missing ${name}`);
    for(const [name,item] of Object.entries(value)) {
      if(!schema.properties?.[name]) {if(schema.additionalProperties===false)fail(`unknown property ${name}`);}
      else validate(schema.properties[name],item,`${location}.${name}`);
    }
  }
}
export const schemas=Object.fromEntries(['dataset','truth','run','output'].map(name=>[name,JSON.parse(readFileSync(new URL(`${name}.schema.json`,import.meta.url),'utf8'))]));
