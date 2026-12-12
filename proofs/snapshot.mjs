import {createServer} from 'node:http';
export const snapshot = {shipment:'SH-1',quantity:40};
if(process.argv[1] && import.meta.url===new URL('file://'+process.argv[1]).href) {
  createServer((req,res)=>{
    if(req.headers.authorization!=='Fixture operator-SH1'){res.writeHead(403).end();return;}
    res.setHeader('Content-Type','application/json');res.end(JSON.stringify(snapshot));
  }).listen(28182,'127.0.0.1');
}
