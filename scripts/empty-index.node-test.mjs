import {test} from "node:test";
import assert from "node:assert/strict";
import {DatabaseSync} from "node:sqlite";
import {mkdtempSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {localFoodCatalogSnapshot} from "../src/features/nutrition/data/localFoodCatalog.generated.ts";
import {buildIndex} from "./build-food-index.mjs";

test("empty catalog stays empty across builds and malformed input cannot replace it",()=>{
  assert.deepEqual(localFoodCatalogSnapshot.entries,[]);
  const path=join(mkdtempSync(join(tmpdir(),"shixu-empty-")),"index.sqlite");
  buildIndex(path);
  buildIndex(path);
  const bytes=readFileSync(path);
  assert.throws(()=>buildIndex(path,{version:"bad",entries:[{id:"bad"}]}));
  assert.deepEqual(readFileSync(path),bytes);
  const db=new DatabaseSync(path,{readOnly:true});
  try {
    assert.equal(db.prepare("PRAGMA integrity_check").get().integrity_check,"ok");
    for(const table of ["foods","food_nutrition","lookup","food_conversion"]){
      assert.equal(db.prepare("SELECT count(*) AS n FROM "+table).get().n,0);
    }
  }finally{db.close()}
});
