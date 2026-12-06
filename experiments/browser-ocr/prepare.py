import pathlib,urllib.request,hashlib,json,concurrent.futures,shutil
root=pathlib.Path(__file__).resolve().parent;assets=root/'public/assets';assets.mkdir(parents=True,exist_ok=True)
urls={name:f'https://paddle-model-ecology.bj.bcebos.com/paddlex/official_inference_model/paddle3.0.0/PP-OCRv5_mobile_{kind}_onnx_infer.tar' for name,kind in [('det.tar','det'),('rec.tar','rec')]}
def get(pair):
 name,url=pair;p=assets/name
 with urllib.request.urlopen(url,timeout=120) as response, p.open('wb') as f:shutil.copyfileobj(response,f)
 return {'file':name,'source':url,'bytes':p.stat().st_size,'sha256':hashlib.sha256(p.read_bytes()).hexdigest()}
with concurrent.futures.ThreadPoolExecutor(2) as pool: result=list(pool.map(get,urls.items()))
for p in (root/'node_modules/onnxruntime-web/dist').iterdir():
 if p.suffix in ['.wasm','.mjs']:shutil.copy2(p,assets/p.name)
(root/'asset-manifest.json').write_text(json.dumps(result,indent=2),encoding='utf-8')
print(json.dumps(result,indent=2))
