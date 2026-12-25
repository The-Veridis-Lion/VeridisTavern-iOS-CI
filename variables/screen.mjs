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
    // This disposable simulator contains only generated chats. Compare
    // parsing of synthetic records inside the installed opening path. Restore
    // all timing hooks between runs, including when validation fails.
    async function inApp(defer) {
        const m={parses:0,decode:0,bytes:0,readWait:0,blocks:0};
        const root=document.getElementById('chat');
        const {eventSource:bus,event_types:ids}=events;
        const zero=now();
        const stamp=()=>now()-zero;
        const startEvent=()=>{m.changeStart=stamp();};
        const endEvent=()=>{m.changeEnd=stamp();};
        const indexReady=()=>{m.indexReady=stamp();};
        const loaded=()=>{m.loaded=stamp();};
        const observer=new MutationObserver(()=>{
            if(!m.mounted && root.querySelector('.mes[mesid="1000"]'))m.mounted=stamp();
        });
        const proto=globalThis.ReadableStreamDefaultReader?.prototype;
        const read=proto?.read;
        const decoder=TextDecoder.prototype.decode;
        const get=globalThis.IDBObjectStore?.prototype?.get;
        const parse=JSON.parse;
        const head='{"name":"'+name+'","mes":"turn ';
        let busy=false,tracked;
        try {
            if(read)proto.read=function(...args){
                const t=stamp(),p=read.apply(this,args);
                p.then(part=>{
                    if(!tracked && part.value?.byteLength>64000)tracked=this;
                    if(tracked!==this)return;
                    m.readStart??=t;
                    m.readWait+=stamp()-t;
                    if(part.done)m.eof=stamp();
                    else {
                        m.firstChunk??=stamp();
                        m.blocks++;
                        m.bytes+=part.value.byteLength;
                    }
                },()=>{});
                return p;
            };
            TextDecoder.prototype.decode=function(...args){
                if(!(args[0]?.byteLength>64000 && args[1]?.stream))return decoder.apply(this,args);
                const t=now();
                const text=decoder.apply(this,args);
                m.decode+=now()-t;
                return text;
            };
            if(get)IDBObjectStore.prototype.get=function(...args){
                const req=get.apply(this,args);
                if(String(args[0]).startsWith('tt_prompts_index:')){
                    m.indexStart=stamp();
                    req.addEventListener('success',()=>{m.indexEnd=stamp();},{once:true});
                }
                return req;
            };
            JSON.parse=function(text,...rest){
                if(busy || (local && !tracked) || typeof text!=='string' || !text.startsWith(head) || rest.length)return parse(text,...rest);
                m.parses++;
                busy=true;
                try {
                    const msg=defer?readers[1].parseChatMessage(text):parse(text);
                    if(m.parses===count)m.lastRow=stamp();
                    return msg;
                }finally{busy=false;}
            };
            bus.makeFirst(ids.CHAT_CHANGED,startEvent);
            bus.on(ids.CHAT_CHANGED,endEvent);
            bus.on(ids.ITEMIZED_PROMPTS_LOADED,indexReady);
            bus.on(ids.CHAT_LOADED,loaded);
            observer.observe(root,{childList:true});
            m.click=stamp();
            await main.selectCharacterById(main.characters.findIndex(x=>x.avatar===avatar),{chatFile:target.fileName});
            m.returned=stamp();
            await frame();await frame();
            m.frames=stamp();
            m.nodes=root.querySelectorAll(':scope > .mes').length;
            check(main.chat.length===count && main.chat.at(-1).variables[1].score===1500 && m.nodes===12,'unexpected projection');
            m.pending=main.chat.filter(msg=>Object.getOwnPropertyDescriptor(msg,'variables')?.get).length;
            check(main.chat[1].variables[1].score===501 && main.chat[0].variables[0].score===73,'history values');
            return m;
        }finally{
            JSON.parse=parse;
            if(read)proto.read=read;
            TextDecoder.prototype.decode=decoder;
            if(get)IDBObjectStore.prototype.get=get;
            observer.disconnect();
            bus.removeListener(ids.CHAT_CHANGED,startEvent);
            bus.removeListener(ids.CHAT_CHANGED,endEvent);
            bus.removeListener(ids.ITEMIZED_PROMPTS_LOADED,indexReady);
            bus.removeListener(ids.CHAT_LOADED,loaded);
        }
    }
    for(const large of [false,true]){
        const fileName=local?'review-chat':large?'timeline-large':'timeline-small';
        target.fileName=fileName;
        const result={large,timings:[],ui:[]};
        outputs.push(result);
        window._timelineStep='write';
        await saveCharacterChatPayload({characterName:name,avatarUrl:avatar,fileName,payload:makeData(large),force:true});
        window._timelineStep='ui';
        const rounds=local?1:large?12:6;
        for(let i=local?0:-2; i<rounds; i++){
            const pair=[];
            for(const side of i%2?[1,0]:[0,1]){
                await sleep(local?40:450);
                pair[side]=await inApp(!!side);
            }
            if(i>=0)result.timings.push(pair);
        }
    }
    return outputs;
}
