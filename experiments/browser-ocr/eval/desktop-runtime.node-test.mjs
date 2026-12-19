import test from 'node:test';
import assert from 'node:assert/strict';
import {createDesktopSession,desktopDetectionCap} from './desktop-runtime.mjs';
import {desktopServerOptions,desktopWorker} from './desktop-server.mjs';

test('desktop benchmark rejects ambiguous and unavailable thread settings before loading models',async()=>{
  for(const threads of [0,2,'6',12]) await assert.rejects(createDesktopSession({threads}),/thread count/);
  await assert.rejects(createDesktopSession(),/isolated/);
});
test('isolated development server serves the pinned, instrumented worker on loopback',t=>{
  let opts;
  try { opts=desktopServerOptions(); }
  catch(e) { if(e.code==='ENOENT'){t.skip('Browser SDK dependencies missing');return;} throw e; }
  assert.equal(opts.server.host,'127.0.0.1');
  assert.ok(opts.server.strictPort);
  assert.equal(opts.server.headers['Cross-Origin-Opener-Policy'],'same-origin');
  let served=false;
  opts.plugins[0].configureServer({middlewares:{use(path,handler){
    assert.equal(path,'/assets/desktop-worker.js');
    handler({},{
      writeHead(status,headers){
        assert.equal(status,200);
        assert.equal(headers['Cross-Origin-Embedder-Policy'],'require-corp');
      },
      end(source){
        assert.ok(source.includes('trace:self.__detTrace'));
        assert.ok(source.includes('e01-rec-replay'));
        assert.equal(source,desktopWorker());
        served=true;
      }
    });
  }}});
  assert.ok(served);
});

test('desktop detection benchmark rejects unverified caps and implicit type conversion',async()=>{
  for(const detectionCap of [0,1920,2048,3072,'2176','2560',NaN,null]) {
    await assert.rejects(createDesktopSession({detectionCap}),/detection cap/);
  }
  for(const detectionCap of [2176,2560,4000]){
    await assert.rejects(createDesktopSession({detectionCap}),/isolated/);
  }
});

test('desktop default uses the verified detector cap',()=>{
  assert.equal(desktopDetectionCap,2176);
});
