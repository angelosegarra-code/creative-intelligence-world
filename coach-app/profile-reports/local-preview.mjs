import http from 'node:http';
import {createReportPreview} from './preview.mjs';
const port=Number(process.env.PORT||3051),origin=process.env.PROFILE_PREVIEW_ORIGIN||'http://127.0.0.1:'+port;
const preview=createReportPreview({origin});
const server=http.createServer(async(req,res)=>{if(req.url==='/'){res.writeHead(303,{Location:'/profile-reports/'});res.end();return;}if(!await preview(req,res)){res.writeHead(404);res.end();}});
server.listen(port,'0.0.0.0',()=>console.log('Fictional report preview listening on '+port));
