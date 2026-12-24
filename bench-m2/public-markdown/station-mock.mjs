import {writeFileSync} from 'node:fs';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import {station} from './long-chat.mjs';

export async function mockStation(){
    const sample=station(), metrics={lists:0,posts:0,frames:0};
    const server=createServer(async(req,res)=>{
        const path=new URL(req.url,'http://127.0.0.1').pathname;
        if(req.method==='GET' && ['/v1/models','/models'].includes(path)) {
            metrics.lists++;
            res.writeHead(200,{'Content-Type':'application/json'});
            res.end(JSON.stringify({object:'list',data:[{id:sample.model,object:'model',created:1700000000,owned_by:'local'}]}));
            return;
        }
        if(req.method!=='POST'||!['/v1/chat/completions','/chat/completions'].includes(path)){
            res.writeHead(404);res.end();return;
        }
        try{
            metrics.requestWall=Date.now();
            const blocks=[];for await(const b of req)blocks.push(b);
            const p=JSON.parse(Buffer.concat(blocks).toString('utf8'));
            metrics.posts++;metrics.stream=p.stream===true;
            metrics.params=[p.model===sample.model,p.temperature===sample.temperature,p.top_p===sample.top,
                p.max_tokens===sample.limit || p.max_completion_tokens===sample.limit];
            metrics.count=p.messages.length;
            const text=p.messages.map(m=>typeof m.content==='string'?m.content:
                Array.isArray(m.content)?m.content.map(x=>x.text||'').join(''):'');
            let last=-1,ordered=true;
            const indexes=sample.history.map((line,i)=>{
                const j=text.findIndex(s=>s.includes(line));
                ordered=ordered && j>last;
                last=j;
                return [j>=0,p.messages[j]?.role===(i%2?'user':'assistant')];
            });
            metrics.present=indexes.filter(x=>x[0]).length;
            metrics.roles=indexes.filter(x=>x[1]).length;
            metrics.ordered=ordered;
            metrics.once=sample.history.every((_,i)=>text.reduce((n,s)=>n+s.split('Station-'+i+'-open ').length-1,0)===1);
            metrics.short=text.some((s,j)=>s.includes(sample.question) && j>last && p.messages[j].role==='user');
            metrics.bytes=Buffer.byteLength(sample.reply);
            if(!metrics.stream){res.writeHead(409);res.end();return;}
            res.socket.setNoDelay(true);
            res.writeHead(200,{'Content-Type':'text/event-stream; charset=utf-8','Cache-Control':'no-cache, no-transform'});
            const send=(delta,finish_reason=null)=>res.write('data: '+JSON.stringify({
                id:'vt-local',object:'chat.completion.chunk',model:sample.model,created:1700000000,
                choices:[{index:0,delta,finish_reason}]})+'\n\n');
            metrics.responseWall=Date.now();
            send({role:'assistant',content:''});
            const begin=performance.now();
            for(let i=0;i<sample.reply.length && !res.destroyed;i+=80) {
                await delay(100);
                send({content:sample.reply.slice(i,i+80)});
                if(i===0){
                    metrics.firstFrameWall=Date.now();
                    writeFileSync(process.env.G16_GO,'1');
                }
                metrics.frames++;
            }
            metrics.elapsed=Math.round(performance.now()-begin);
            send({},'stop');res.end('data: [DONE]\n\n');
        }catch{
            metrics.mockError=true;res.destroy();
        }
    });
    await new Promise((done,fail)=>{server.once('error',fail);server.listen(0,'127.0.0.1',done)});
    const url='http://127.0.0.1:'+server.address().port+'/v1';
    return {url,metrics,close(){server.close();server.closeAllConnections()}};
}
