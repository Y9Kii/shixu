// npm development and preview only. Production starts Python without Node.
import {spawn} from "node:child_process";
import {existsSync} from "node:fs";
import {createInterface} from "node:readline";
import {createServer, preview} from "vite";
import {parseArgs} from "node:util";

const python=process.platform==="win32"?".venv/Scripts/python.exe":".venv/bin/python";
if (!existsSync(python)) throw Error("请先按 README 安装 .venv 与后端依赖");
if(["standalone","api"].includes(process.argv[2])){
  const standalone=process.argv[2]==="standalone";
  const args=process.argv.slice(3);
  if(standalone && args.length && !args[0].startsWith("--")){
    const [host,port="5173",...flags]=args;
    args.splice(0,args.length,"--host",host,"--port",port,...flags);
  }
  const proc=spawn(python,["-m","backend",...(standalone?["--web","--port","5173"]:[]),...args],
                   {stdio:"inherit",windowsHide:true});
  process.on("exit",()=>proc.kill());
  proc.on("exit",code=>process.exit(code??1));
}else{
const {values} = parseArgs({args: process.argv.slice(3),options:{
  port:{type:"string"},host:{type:"string",default:"127.0.0.1"},strictPort:{type:"boolean"},
}});
if (!["localhost","127.0.0.1"].includes(values.host)) throw Error("局域网请使用带 HTTPS 和口令的 serve:local-ocr");
const mode=process.argv[2];
const port=Number(values.port ?? (mode==="preview"?4173:5173));
if (!Number.isInteger(port)||port<1||port>65535) throw Error("端口无效");
const backend=spawn(python,["-m","backend","--port","0","--origin","http://"+values.host+":"+port],{
  stdio:["ignore","pipe","inherit"],windowsHide:true,
});
let closing=false;
process.on("exit",()=>backend.kill());
backend.once("exit",code=>{if(!closing)process.exit(code||1)});
for(const signal of ["SIGINT","SIGTERM"])process.once(signal,()=>{closing=true;process.exit(0)});
try {
  const lines=createInterface({input:backend.stdout});
  const {value:url}=await lines[Symbol.asyncIterator]().next();
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(url)) throw Error("后端未启动");
  const opts={host:values.host,port,strictPort:true,proxy:{"/api":{target:url,changeOrigin:true}}};
  const server=mode==="preview" ? await preview({preview:opts}) : await createServer({mode,server:opts});
  if(mode!=="preview")await server.listen();
  server.printUrls();
} catch(error) {
  closing=true;backend.kill();throw error;
}
}
