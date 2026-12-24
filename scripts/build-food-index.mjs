import {DatabaseSync} from "node:sqlite";
import {renameSync, rmSync, existsSync} from "node:fs";
import {randomUUID} from "node:crypto";
import {fileURLToPath, pathToFileURL} from "node:url";
import {localFoodCatalogSnapshot} from "../src/features/nutrition/data/localFoodCatalog.generated.ts";
import {focusFoods,refuse,preparationOf} from "../src/features/nutrition/domain/foodIdentity.ts";
import {searchAliases} from "../src/features/nutrition/domain/foodNames.ts";

const output = fileURLToPath(new URL("../backend/food-index.sqlite",import.meta.url));
export function buildIndex(path = output, snapshot = localFoodCatalogSnapshot) {
  // A fresh file makes a failed upgrade invisible to readers, even on first install.
  const temp = path+"."+randomUUID()+".tmp";
  const db = new DatabaseSync(temp);
  try {
    db.exec(`PRAGMA foreign_keys=ON; BEGIN;
      CREATE TABLE foods(id TEXT PRIMARY KEY, name TEXT NOT NULL, aliases TEXT NOT NULL,
        category TEXT NOT NULL, cut TEXT NOT NULL, weighing TEXT NOT NULL) STRICT;
      CREATE TABLE food_nutrition(
        food_id TEXT NOT NULL REFERENCES foods, reference_id TEXT PRIMARY KEY,
        catalog_id TEXT NOT NULL UNIQUE, original_name TEXT NOT NULL, state TEXT NOT NULL,
        skin TEXT NOT NULL, preparation TEXT NOT NULL, basis INTEGER CHECK(basis=100) NOT NULL,
        unit TEXT CHECK(unit IN ('g','ml')) NOT NULL, nutrients TEXT NOT NULL,
        source TEXT NOT NULL, version TEXT NOT NULL, code TEXT NOT NULL, url TEXT NOT NULL,
        catalog_version TEXT NOT NULL, UNIQUE(source,version,code), UNIQUE(food_id,reference_id)
      ) STRICT;
      CREATE TABLE food_conversion(
        food_id TEXT NOT NULL, reference_id TEXT NOT NULL, conditions TEXT NOT NULL,
        from_basis TEXT NOT NULL, to_basis TEXT NOT NULL, low REAL NOT NULL, high REAL NOT NULL,
        unit TEXT NOT NULL, evidence TEXT NOT NULL, version TEXT NOT NULL,
        FOREIGN KEY(food_id,reference_id) REFERENCES food_nutrition(food_id,reference_id),
        CHECK(low>0 AND low<=high AND ((unit='g/piece' AND from_basis='piece')
          OR (unit='ratio' AND high<=1 AND from_basis='gross')) AND to_basis='edible')
      ) STRICT;
      CREATE INDEX food_by_identity ON food_nutrition(food_id);
      CREATE TABLE lookup(term TEXT NOT NULL,food_id TEXT NOT NULL REFERENCES foods, catalog_id TEXT REFERENCES food_nutrition(catalog_id));
      CREATE INDEX by_name ON lookup(term);`);
    const addFood=db.prepare("INSERT INTO foods VALUES(?,?,?,?,?,?)");
    const addNutrition=db.prepare("INSERT INTO food_nutrition VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)");
    const addConversion=db.prepare("INSERT INTO food_conversion VALUES(?,?,?,?,?,?,?,?,?,?)");
    const addName=db.prepare("INSERT INTO lookup VALUES(?,?,?)");
    const entries=new Map(snapshot.entries.map(e=>[e.id,e]));
    const owners=new Set();
    function add(row) {
      const aliases=new Set(row.aliases);
      for(const id of row.refs){
        const e=entries.get(id);
        if (!e || owners.has(id) || e.attributes.category!==row.category) throw Error("无效关联 "+id);
        owners.add(id);
        for(const term of [e.name,...e.aliases,...(searchAliases[id]??[])]) aliases.add(term);
      }
      aliases.delete(row.name);
      addFood.run(row.id,row.name,JSON.stringify([...aliases]),row.category,row.cut,row.weighing);
      for (const term of new Set([row.name,...row.aliases])) addName.run(term,row.id,null);
      for(const id of row.refs) {
        const e=entries.get(id), a=e.attributes, source=e.source;
        const code=source.recordId ?? id.split(":")[1];
        if(typeof code!=="string" || !code.trim() || !source.version || !source.url ||
          !["energy","protein","fat","carbs","fiber"].every(k=>Number.isFinite(e.nutrients[k])&&e.nutrients[k]>=0))
          throw Error("无效来源或营养 "+id);
        const ref=snapshot.version+"/"+id;
        addNutrition.run(row.id,ref,id,e.name,a.state,a.skin,preparationOf(id,a.preparation),
          e.basis.amount,e.basis.unit,JSON.stringify(e.nutrients),source.name,source.version,code,source.url,snapshot.version);
        for(const term of new Set([e.name,...e.aliases,...(searchAliases[id]??[])])) {
          if(term!==row.name && !row.aliases.includes(term)) addName.run(term,row.id,id);
        }
        const convert=(range,from,unit,evidence)=>{
          if(e.basis.unit!=="g" || ![range.min,range.max].every(Number.isFinite)) throw Error("无效换算 "+id);
          addConversion.run(row.id,ref,JSON.stringify(a),from,"edible",range.min,range.max,unit,evidence,source.version);
        };
        for(const portion of e.portions) {
          if(portion.unit!=="piece") throw Error("无效份量");
          convert(portion.edibleGrams,"piece","g/piece",e.legacy?.portionNote??source.url);
        }
        if (id===refuse.id) {
          if (source.version!==refuse.version || a.state!=="raw" || a.skin!=="withSkin" ||
            a.preparation || row.id!=="wing" || e.edibleRatio) throw Error("换算适用条件已变");
          convert({min:refuse.ratio,max:refuse.ratio},"gross","ratio",refuse.evidence);
        }
        if(e.edibleRatio) convert(e.edibleRatio,"gross","ratio",source.url);
      }
    }
    for(const row of focusFoods) add(row);
    for(const e of snapshot.entries) if(!owners.has(e.id)) add({id:e.id,name:e.name,aliases:[],
      category:e.attributes.category,cut:e.attributes.cut??"",weighing:"edible",refs:[e.id]});
    if(db.prepare("PRAGMA foreign_key_check").get() || owners.size!==snapshot.entries.length) throw Error("目录关联异常");
    db.exec("COMMIT");
    db.close();
    if(existsSync(path)){
      const old=new DatabaseSync(path,{readOnly:true});
      try { old.prepare("SELECT catalog_id FROM food_nutrition LIMIT 0").all(); } finally { old.close(); }
    }
    renameSync(temp,path);
  } finally {
    if(db.isOpen) db.close();
    rmSync(temp,{force:true});
  }
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) buildIndex();
