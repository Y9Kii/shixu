// Differential test only. Build the isolated alias rules in memory, never overwrite product rules.
import {build} from "vite";
import {execFileSync} from "node:child_process";
import assert from "node:assert/strict";
import {pilot,termKey,pilotNames} from "../src/features/nutrition/domain/mainlandPilot.ts";

const bundle=await build({configFile:false,publicDir:false,logLevel:"silent",
  build:{write:false,target:"es2023",minify:false,lib:{
    name:"trial",entry:"src/features/nutrition/domain/mainlandPilot.ts",formats:["iife"]}}});
const code=[bundle].flat()[0].output.find(out=>out.type==="chunk").code;
const queries=[...new Set([...pilot.flatMap(f=>[f.name,...f.terms]),"葫","COURGETTE","  西 葫 芦  ","绿節瓜","半只鸡翅","栉瓜"])];
const expected=queries.map(q=>[termKey(q),pilotNames(q)]);
const python=process.platform==="win32"?".venv/Scripts/python.exe":".venv/bin/python";
const result=execFileSync(python,["-X","utf8","-c",`
import json,sys,sqlite3,quickjs
data=json.load(sys.stdin)
ctx=quickjs.Context()
ctx.eval(data["code"])
resolve=ctx.eval("(word)=>JSON.stringify([trial.termKey(word),trial.pilotNames(word)])")
db=sqlite3.connect(":memory:")
db.executescript("""
PRAGMA foreign_keys=ON;
CREATE TABLE identities(id TEXT PRIMARY KEY, parent TEXT REFERENCES identities(id) DEFERRABLE INITIALLY DEFERRED) STRICT;
CREATE TABLE lookup(term TEXT, id TEXT REFERENCES identities(id), PRIMARY KEY(term,id)) STRICT;
""")
with db:
 for row in data["rows"]:
  db.execute("INSERT INTO identities VALUES(?,?)",(row["id"],row["parent"]))
  db.executemany("INSERT INTO lookup VALUES(?,?)",[(t,row["id"]) for t in row["terms"]])
out=[]
for query in data["queries"]:
 term,ids=json.loads(resolve(query))
 actual=[r[0] for r in db.execute("SELECT id FROM lookup WHERE term=? ORDER BY rowid",(term,))]
 if actual!=ids: raise RuntimeError("index disagreement")
 out.append([term,ids])
print(json.dumps(out))
`],{input:JSON.stringify({code,queries,rows:pilot.map(r=>({id:r.id,parent:r.parent,
  terms:[...new Set([r.name,...r.terms].map(termKey))]}))}),encoding:"utf8",windowsHide:true});
assert.deepEqual(JSON.parse(result),expected);
console.log(queries.length,"isolated name queries agree across TS, QuickJS and SQLite. No nutrient samples admitted.");
