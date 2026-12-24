import assert from "node:assert/strict";
import {test} from "node:test";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {DatabaseSync} from "node:sqlite";
import {buildIndex} from "./build-food-index.mjs";
import {localFoodCatalogSnapshot as source} from "../src/features/nutrition/data/localFoodCatalog.generated.ts";

test("rebuild preserves codes, rejects duplicate sources and rolls back invalid dimensions",()=>{
  const dir=mkdtempSync(join(tmpdir(),"food-index-"));
  const file=join(dir,"test.sqlite");
  try{
    buildIndex(file); buildIndex(file);
    const db=new DatabaseSync(file,{readOnly:true});
    try{
      const rows=db.prepare("SELECT * FROM food_nutrition ORDER BY catalog_id").all();
      assert.equal(rows.length,417);
      for(const [index,row] of rows.entries()){
        const e=source.entries[index];
        assert.equal(row.catalog_id,e.id);
        assert.equal(row.original_name,e.name);
        assert.equal(row.catalog_version,source.version);
        assert.equal(row.code,e.source.recordId??e.id.split(":")[1]);
        assert.equal(row.version,e.source.version);
        assert.deepEqual(JSON.parse(row.nutrients),e.nutrients);
      }
      assert.equal(rows.find(r=>r.catalog_id==="srlegacy:05100").code,"05100");
      assert.deepEqual(db.prepare("PRAGMA foreign_key_check").all(),[]);
    }finally{db.close();}
    const before=readFileSync(file);
    for(const change of [
      e=>{e.basis.unit="oz";},e=>{e.edibleRatio={min:0,max:1};},
      e=>{e.source.recordId=88;},e=>{e.nutrients.energy=NaN;},
      (e,all)=>all.push({...e,id:"duplicate",source:{...e.source,recordId:e.source.recordId??e.id.split(":")[1]}}),
      (_,all)=>all.splice(all.findIndex(e=>e.id==="tfda:I0406102"),1),
    ]){
      const bad=structuredClone(source);
      change(bad.entries[0],bad.entries);
      assert.throws(()=>buildIndex(file,bad));
      assert.deepEqual(readFileSync(file),before);
    }
  }finally{rmSync(dir,{recursive:true,force:true});}
});
