// Runs only in a fresh simulator. The inputs are synthetic and all results are
// durations, counts or verification flags. Use the shipped app's own storage.
async function nativeRun(readers, local=false, n=12) {
    const now=()=>performance.now();
    const sleep=ms=>new Promise(done=>setTimeout(done,ms));
    const frame=()=>new Promise(done=>requestAnimationFrame(done));
    const check=(ok,msg)=>{ if(!ok)throw Error(msg); };
    const load=path=>import(new URL('/'+path,location.href).href);
    const main=await load('script.js');
    const {power_user}=await load('scripts/power-user.js');
    const {saveCharacterChatPayload}=await load('scripts/tauri/chat/transport.js');
    const {createByteStreamService}=await load('tauri/main/services/files/byte-stream-service.js');
    const events=await load('scripts/events.js');
    const invoke=(...args)=>window.__TAURI__.core.invoke(...args);
    const name=local?'Review':'TimelineSynthetic';
    let avatar='Review.png';
    if(!local) {
        const response=await fetch('/api/characters/create',{method:'POST',headers:main.getRequestHeaders(),
            body:JSON.stringify({ch_name:name,first_mes:'Test',description:'Synthetic timing probe'})});
        check(response.ok,'fixture creation '+response.status);
        avatar=(await response.text()).trim();
        await main.getCharacters();
        check(main.characters.some(item=>item.avatar===avatar),'fixture selection');
    }
    power_user.chat_truncation=12;
    power_user.cold_swipes_enabled=false;
    const count=1001;
    function makeData(large) {
        const entries=[{chat_metadata:{integrity:crypto.randomUUID?.() || "synthetic-"+Date.now()}}];
        for(let i=0;i<count;i++){
            const data={score:500+i};
            if(large)data.entries=Array.from({length:160},(_,j)=>({
                name:'虚构记录'+j,score:j,index:i,label:'木',active:true,stats:[1,2,3,4],bag:{id:j,qty:i}
            }));
            const mes='turn '+i+' 示例文字。'.repeat(12);
            entries.push({name,mes,is_user:false,is_system:false,extra:{},send_date:'2026-01-01T12:00:00Z',
                swipe_id:1,swipes:['alternate',mes],swipe_info:[{extra:{}},{extra:{}}],
                variables_initialized:[true,true],variables:[{score:73},data]});
        }
        return entries;
    }
    const target={kind:'character', characterId:avatar.replace(/\.png$/i,''),fileName:''};
    const outputs=window._timelineResults=[];
    // Submit one request before the consumer starts parsing the previous block.
    // A single pending request per resource keeps the read order deterministic.
    function aheadStream(rid,call) {
        let pending,closed=false;
        const request=()=>call('read_bytes',{rid}).then(bytes=>({bytes}),error=>({error}));
        async function close(){
            if(closed)return;closed=true;
            await call('plugin:resources|close',{rid});
        }
        return new ReadableStream({
            async pull(controller){
                const next=await(pending||request());
                if(closed)return;
                if(next.error){await close();throw next.error;}
                if(!next.bytes.byteLength){await close();controller.close();return;}
                pending=request();
                controller.enqueue(new Uint8Array(next.bytes));
            },
            cancel:close
        },{highWaterMark:0});
    }
    async function timeReader(which){
        let calls=0,size=0,wait=0,close=0;
        async function call(cmd,args) {
            const start=now(),v=await invoke(cmd,args),t=now()-start;
            if(cmd==='read_bytes'){wait+=t;size+=v.byteLength;calls++;}
            else close+=t;
            return v;
        }
        const start=now();
        const rid=await invoke('open_chat_payload_jsonl',{target,allowNotFound:false});
        const opened=now();
        const stream=which===2?aheadStream(rid,call):createByteStreamService({invoke:call}).createByteStream(rid);
        const p=await readers[which===0?0:1].jsonlStreamToPayload(stream,{deferVariables:true});
        let sum=0;
        for(let i=count;i>count-12;i--)sum+=p[i].variables[1].score;
        const stop=now();
        check(sum===17934 && p.length===1002 && p[1].variables[1].score===500,'history');
        return {open:opened-start,requests:calls,size,wait,close,total:stop-start};
    }
    async function ui(direct) {
        const m={};
        const root=document.querySelector('#chat');
        const changed=()=>{m.changeEnd=now()-start;};
        const loaded=()=>{m.loaded=now()-start;};
        const first=()=>{m.changeStart=now()-start;};
        const observer=new MutationObserver(()=>{
            if(!m.mounted && root.querySelector('.mes[mesid="1000"]'))m.mounted=now()-start;
        });
        const {eventSource:bus,event_types:ids}=events;
        bus.makeFirst(ids.CHAT_CHANGED,first);
        bus.on(ids.CHAT_CHANGED,changed);
        bus.on(ids.CHAT_LOADED,loaded);
        observer.observe(root,{childList:true});
        const start=now();
        try{
            if(direct) await main.selectCharacterById(main.characters.findIndex(c=>c.avatar===avatar),{chatFile:target.fileName});
            else await main.openCharacterChat(target.fileName,avatar);
            m.returned=now()-start;
            await frame(); await frame();
            m.frames=now()-start;
            m.nodes=root.querySelectorAll(':scope > .mes').length;
            check(main.chat.length===count && main.chat.at(-1).variables[1].score===1500 && m.nodes>0,'render');
            return m;
        } finally {
            observer.disconnect();
            bus.removeListener(ids.CHAT_CHANGED,first);
            bus.removeListener(ids.CHAT_CHANGED,changed);
            bus.removeListener(ids.CHAT_LOADED,loaded);
        }
    }
    for(const large of [false,true]){
        const nameOfChat=local?'review-chat':large?'timeline-large':'timeline-small';
        target.fileName=nameOfChat;
        const result={large,timings:[],ui:[]};
        outputs.push(result);
        window._timelineStep='write';
        await saveCharacterChatPayload({characterName:name,avatarUrl:avatar,fileName:nameOfChat,payload:makeData(large),force:true});
        window._timelineStep='native';
        const channel=new MessageChannel();
        const task=()=>new Promise(done=>{channel.port1.onmessage=()=>done();channel.port2.postMessage(1);});
        const t=now();
        for(let i=0;i<12;i++)await task();
        result.twelveTasks=now()-t;
        channel.port1.close();channel.port2.close();
        const order=[[0,1,2],[1,2,0],[2,0,1],[2,1,0],[1,0,2],[0,2,1]];
        for(let i=-1;i<n;i++){
            const pair=[];
            for(const which of order[(i+order.length)%order.length]){
                await frame();
                pair[which]=await timeReader(which);
            }
            check(pair.every(x=>x.size===pair[0].size && x.size>0 && x.requests===pair[0].requests),'stream integrity');
            if(i>=0)result.timings.push(pair);
        }
        window._timelineStep='ui';
        try{
            for(let i=-1;i<Math.min(n,8);i++){
                const sample=[];
                for(const which of i%2?[1,0]:[0,1]){
                    await sleep(local?25:400);
                    sample[which]=await ui(which===1);
                }
                if(i>=0)result.ui.push(sample);
            }
        }catch(error){result.uiError=String(error.message).slice(0,150);}
    }
    return outputs;
}
