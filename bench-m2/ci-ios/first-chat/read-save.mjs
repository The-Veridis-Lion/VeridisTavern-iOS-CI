// Compare frontend decoding, reading the most recent 12 states, then preparing a full save.
// Stock SillyTavern 1.19.1 at 82b64a45, public/script.js getChat(): await response.json().
// Data is already resident on both sides. No server, network, filesystem or DOM timings.
export async function compareHistory(pairs=12) {
    const moduleAt=path=>import(new URL(path,location.href).href);
    const {jsonlStreamToPayload,payloadToJsonl}=await moduleAt('/scripts/tauri/chat/jsonl.js');
    const {createByteStreamService}=await moduleAt('/tauri/main/services/files/byte-stream-service.js');
    const encoder=new TextEncoder();
    const results=[];
    const check=(value,why)=>{if(!value)throw new Error(why);};
    const frame=()=>new Promise(resolve=>requestAnimationFrame(resolve));
    for(const heavy of [false,true]){
        const lines=[JSON.stringify({chat_metadata:{integrity:'sample'}})];
        for(let i=0;i<1001;i++){
            const state={score:i+500};
            if(heavy)state.items=Array.from({length:160},(_,j)=>({
                name:'示例物品'+j,index:i,active:true,score:j,tag:'木',stats:[1,2,3,4],bag:{id:j,qty:i}
            }));
            const mes='turn '+i+' 示例文字。'.repeat(12);
            lines.push(JSON.stringify({name:'Sample',mes,is_user:false,is_system:false,extra:{},
                send_date:'2026-01-01T12:00:00Z',swipe_id:1,swipes:['alternate',mes],swipe_info:[{extra:{}},{extra:{}}],
                variables_initialized:[true,true],variables:[{score:73},state]}));
        }
        const json=encoder.encode('['+lines.join(',')+']');
        const jsonl=encoder.encode(lines.join('\n'));
        // Build an independent expected serialization before timing either side.
        const expected=lines.slice();
        const last=JSON.parse(expected.at(-1));
        last.variables[1].score++;
        expected[expected.length-1]=JSON.stringify(last);
        const expectedSt='{"ch_name":"Sample","file_name":"test","chat":['+expected.join(',')+'],"avatar_url":"Sample.png","force":false}';
        const expectedVt=expected.join('\n');
        const chunks=[];
        const block=4*1024*1024;
        for(let i=0;i<jsonl.length;i+=block)chunks.push(jsonl.subarray(i,i+block));
        const eof=new Uint8Array();
        const result={heavy,rows:1001,json:json.length,jsonl:jsonl.length,pairs:[]};
        async function read(side){
            let offset=0,closed=false;
            const response=side==='st'?new Response(json,{headers:{'Content-Type':'application/json'}}):null;
            const service=createByteStreamService({invoke:async cmd=>{
                if(cmd==='read_bytes')return chunks[offset++]??eof;
                if(cmd==='plugin:resources|close'){closed=true;return;}
                throw new Error(cmd);
            }});
            await frame();
            const start=performance.now();
            const data=response ? await response.json() :
                await jsonlStreamToPayload(service.createByteStream(1,{readAhead:true}),{deferVariables:true});
            const decode=performance.now()-start;
            const header=data.shift();
            let score=0;
            for(let i=data.length-12;i<data.length;i++){
                const msg=data[i];
                score+=msg.variables[msg.swipe_id].score;
            }
            const elapsed=performance.now()-start;
            check(header.chat_metadata.integrity==='sample' && data.length===1001 && score===17934,'latest');
            check(response || closed,'close');
            // Save only a change to the very last message. Measure to a complete JSON string, before UTF-8 or any transfer.
            const pending=data.filter(m=>Object.getOwnPropertyDescriptor(m,'variables')?.get).length;
            check(pending===(heavy && !response?989:0),'pending');
            data.at(-1).variables[1].score++;
            const saveStart=performance.now();
            const wire=response ? JSON.stringify({ch_name:'Sample',file_name:'test',chat:[header,...data],avatar_url:'Sample.png',force:false}) : payloadToJsonl([header,...data]);
            const save=performance.now()-saveStart;
            // Validate the serialized result outside the timed section.
            check(wire===(response?expectedSt:expectedVt),'save payload');
            check(data.filter(m=>Object.getOwnPropertyDescriptor(m,'variables')?.get).length===pending,'deferred state changed');
            check(data[0].variables[1].score===500 && data[0].variables[0].score===73,'first');
            check(data[543].variables[1].score===1043,'middle');
            if(heavy)check(data[543].variables[1].items.at(-1).bag.qty===543,'nested');
            return {decode,elapsed,pending,save};
        }
        for(let n=-2;n<pairs;n++){
            const pair={};
            for(const side of n%2?['vt','st']:['st','vt'])pair[side]=await read(side);
            if(n>=0)result.pairs.push(pair);
        }
        results.push(result);
    }
    return results;
}
