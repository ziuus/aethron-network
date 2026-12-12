import {snapshot} from "./snapshot.mjs";
import {build} from 'esbuild';
import {chromium} from 'playwright-core';
import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const host = '<nav><a href="#fleet">Fleet</a></nav><main></main><script type="module" src="/feature.js"></script>';
const digest = createHash('sha256').update(host).digest('hex');
let artifact;
const server = createServer((req,res) => {
  if(req.url==='/snapshot'){
    if(req.headers.cookie!=='fixture=operator'){res.writeHead(403).end();return;}
    res.end(JSON.stringify(snapshot));return;
  }
  if(req.url==='/feature.js'){res.setHeader('Content-Type','text/javascript');res.end(artifact);return;}
  res.setHeader('Content-Type','text/html');res.end(host);
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const url='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'/usr/bin/chromium',headless:true,chromiumSandbox:true});
try {
  const page=await browser.newPage();
  page.on('pageerror',err=>console.error(err.message));
  page.on('console',msg=>console.error(msg.type(),msg.text()));
  await page.context().addCookies([{name:'fixture',value:'operator',url}]);
  for(const release of ['v1','v2']){
    const entry = "import React from 'react'; import {createRoot} from 'react-dom/client'; import Fleet from './Fleet.jsx'; const data=await (await fetch('/snapshot')).json();createRoot(document.querySelector('main')).render(React.createElement(Fleet,{...data,release:"+JSON.stringify(release)+"}));";
    const built=await build({stdin:{contents:entry,resolveDir:process.cwd()},alias:{'react-native':'react-native-web'},bundle:true,format:'esm',write:false});
    artifact=built.outputFiles[0].contents;
    await page.goto(url);
    await page.waitForFunction(() => document.querySelector('main')?.textContent?.includes('SH-1'), null, {timeout:15000}); console.log('dom',await page.locator('body').innerText());
    await page.getByText('SH-1 · 40 · '+release).waitFor();
    await page.getByRole('link').click();
    assert.equal(new URL(page.url()).hash,'#fleet');
    assert.equal(createHash('sha256').update(await (await fetch(url)).text()).digest('hex'),digest);
    console.log(release,'host',digest,'feature',createHash('sha256').update(artifact).digest('hex'), await page.locator('main').innerText());
  }
} finally {await browser.close();server.close();}
