// Local CI mail sink only. Never forwards mail or listens on a public interface.
import {SMTPServer} from 'smtp-server';
import {createServer} from 'node:http';

const messages=[];
const smtp=new SMTPServer({
 disabledCommands:['STARTTLS','AUTH'],hideSTARTTLS:true,
 onData(stream,session,done){
  let raw='';stream.on('data',chunk=>{raw+=chunk;});
  stream.on('end',()=>{messages.push({to:session.envelope.rcptTo.map(r=>r.address),raw});if(messages.length>50)messages.shift();done();});
 },
});
smtp.listen(11025,'127.0.0.1');
const http=createServer((req,res)=>{
 res.setHeader('Content-Type','application/json');
 if(req.url==='/health'){res.end('{"ok":true}');return;}
 if(req.url==='/messages'&&req.method==='GET'){res.end(JSON.stringify(messages));return;}
 if(req.url==='/messages'&&req.method==='DELETE'){messages.length=0;res.end('{"ok":true}');return;}
 res.writeHead(404);res.end('{}');
});
http.listen(11026,'127.0.0.1');
for(const signal of ['SIGTERM','SIGINT'])process.on(signal,()=>{smtp.close();http.close();});
