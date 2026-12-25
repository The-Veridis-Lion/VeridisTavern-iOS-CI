// Runs inside a fresh app profile. No model, network replay, user chat or third-party extension.
async function sessions(side, settings) {
    const vt = side === 'vt';
    const load = file => import(new URL('/' + file, location.href).href);
    const main = await load('script.js');
    const {power_user: prefs} = await load('scripts/power-user.js');
    const {oai_settings: provider} = await load('scripts/openai.js');
    const {extensionNames} = await load('scripts/extensions.js');
    const {eventSource, event_types} = await load('scripts/events.js');
    const frame = () => new Promise(resolve => requestAnimationFrame(resolve));
    const sleep = ms => new Promise(resolve => setTimeout(resolve,ms));
    const settle = async () => {await frame(); await frame();};
    const now = () => performance.now();
    const round = x => Math.round(x * 100) / 100;
    const check = (ok, why) => {if (!ok) throw Error(why);};
    const box = document.getElementById('chat');
    const rows = () => box.querySelectorAll(':scope > .mes');
    const last = () => box.querySelector(':scope > .mes:last-of-type .mes_text') || [...rows()].at(-1)?.querySelector('.mes_text');
    const out = {side, viewport:[innerWidth,innerHeight,devicePixelRatio],thirdParty:extensionNames.filter(x=>/third-party|cocktail/i.test(x)).length, measures:{}, tests:{}};
    const step = name => {window.runState.step=name; window.runState.last=Date.now();};
    const saveRound = (key, i, obj) => {
        if (i >= 0) (out.measures[key] ??= []).push(obj);
        window.runState.result = out;
    };
    check(!out.thirdParty && document.visibilityState==='visible','expected a clean visible app');
    step('setup');
    Object.assign(prefs,{chat_truncation:12,cold_swipes_enabled:false,streaming_fps:60,stream_fade_in:false,tokenizer:0});
    if (main.main_api !== 'openai') main.changeMainAPI('openai');
    Object.assign(provider,{chat_completion_source:'custom',custom_url:'https://replay.invalid/v1',custom_model:'replay',openai_max_tokens:1024,openai_max_context:8192,stream_openai:true,function_calling:false});
    const name = 'Sample';
    let avatar;
    {
        const r=await fetch('/api/characters/create',{method:'POST',headers:main.getRequestHeaders(),body:JSON.stringify({ch_name:name,first_mes:'Hello',description:'Synthetic'})});
        check(r.ok,'create '+r.status);
        avatar=(await r.text()).trim();
        await main.getCharacters();
    }
    const id=main.characters.findIndex(c=>c.avatar===avatar);
    check(id>=0,'test character');
    const scenarios={
        seed:[4,'short'], plain:[80,'plain'],rich:[80,'rich'], long:[1001,'dense'],
        shortStream:[6,'short'],longStream:[6,'short']
    };
    const plain='清晨，石桥边的小店刚刚开门。店主把一篮面包放上窗台。';
    const rich='**沿着河岸走**，能望见桥下的船。*远处的钟响了。*\n\n- 面包与牛奶\n- 一把铜钥匙\n\n> 回到街角，等第一班车。\n\n'+'地图标着 '+String.fromCharCode(96)+'A-07'+String.fromCharCode(96)+'，<span>下一站是书店</span>。';
    const textFor=(file,i,type)=>file+'-'+i+' '+(type==='rich'?Array(4).fill(rich).join('\n\n'):type==='plain'?plain.repeat(7):type==='dense'?plain.repeat(5):plain);
    async function seed(file) {
        const [n,type]=scenarios[file];
        const payload=[{chat_metadata:{integrity:'sample-'+file}}];
        for(let i=0;i<n;i++){
            const mes=textFor(file,i,type);
            const record={name,mes,is_user:false,is_system:false,send_date:'2026-01-01T12:00:00Z',extra:{},
                swipe_id:1,swipes:['alternate',mes],swipe_info:[{extra:{}},{extra:{}}]};
            if(type==='dense'){
                record.variables_initialized=[true,true];
                record.variables=[{score:73},{score:500+i,items:Array.from({length:160},(_,j)=>({name:'物品'+j,index:i,active:true,score:j,tag:'木',stats:[1,2,3,4],bag:{id:j,qty:i}}))}];
            }
            payload.push(record);
        }
        if(vt) {
            const {saveCharacterChatPayload}=await load('scripts/tauri/chat/transport.js');
            await saveCharacterChatPayload({characterName:name,avatarUrl:avatar,fileName:file,payload,force:true});
        } else {
            const r=await fetch('/api/chats/save',{method:'POST',headers:main.getRequestHeaders(),body:JSON.stringify({ch_name:name,file_name:file,chat:payload,avatar_url:avatar,force:true})});
            check(r.ok,'seed '+file+' '+r.status);
        }
    }
    const open=async file=>{await main.openCharacterChat(file);};
    const verify=(file,more=0)=>{
        const [n]=scenarios[file];
        check(main.chat.length===n && rows().length===Math.min(n,12+more),'rows '+file+' '+main.chat.length+' '+rows().length);
        check(last()?.textContent.includes(file+'-'+(n-1)+' '),'wrong message '+file);
        check(last().getBoundingClientRect().height>0,'empty layout');
    };
    for(const file of Object.keys(scenarios)){step('seed-'+file); await seed(file);}
    {
        main.characters[id].chat='seed';
        await main.selectCharacterById(id,vt?{chatFile:'seed'}:{});
    }
    await settle();verify('seed');
    const trials=settings.trials, streams=settings.streams;
    const timed=async op=>{
        const start=now();
        await op();
        const value=box.scrollHeight;
        check(value>0,'layout');
        return round(now()-start);
    };
    async function navigate(file,action){
        const tag=file+'-'+(scenarios[file][0]-1)+' ';
        let dom=null, next=null, armed=false;
        const ready=new Promise(resolve=>{
            const observer=new MutationObserver(()=>{
                if(armed || !last()?.textContent.includes(tag))return;
                armed=true;observer.disconnect();dom=now();
                requestAnimationFrame(()=>{last()?.getBoundingClientRect();next=now();resolve();});
            });
            observer.observe(box,{childList:true,subtree:true});
        });
        const start=now();
        await action();
        const done=now();
        await Promise.race([ready,sleep(5000)]);
        check(next!==null,'new DOM frame '+file);
        verify(file);await settle();
        return {dom:round(dom-start),frame:round(next-start),done:round(done-start)};
    }
    async function history(file,i){
        step('switch-'+file+'-'+i);
        await open('seed');await settle();verify('seed');
        saveRound('switch-'+file,i,await navigate(file,()=>open(file)));
        step('reload-'+file+'-'+i);
        saveRound('reload-'+file,i,await navigate(file,()=>main.reloadCurrentChat()));
        if(file==='long'){
            step('persist-'+i);
            check(main.chat[0].variables[1].score===501+i,'prior value');
            main.chat_metadata.note=String(i);
            const metadata=await timed(()=>main.saveMetadata());
            await settle();
            main.chat[0].variables[1].score++;
            const full=await timed(()=>main.saveChatConditional());
            await main.reloadCurrentChat();await settle();verify(file);
            check(main.chat_metadata.note===String(i)&&main.chat[0].variables[1].score===502+i&&main.chat[0].variables[0].score===73,'preserved scores');
            saveRound('persist',i,{metadata,full});
            return;
        }
        step('render-'+file+'-'+i);
        await main.clearChat({clearData:false});await settle();
        check(rows().length===0&&main.chat.length===80,'clear without data');
        const initial=await timed(()=>main.printMessages());verify(file);
        await settle();
        const more=await timed(()=>main.showMoreMessages(24));verify(file,24);
        await settle();
        const buttons=await timed(async()=>{for(let k=0;k<10;k++)main.refreshSwipeButtons(true,false);});
        const editing=await timed(async()=>main.select_selected_character(id));
        const row=main.chat.at(-1);
        const update=await timed(async()=>{for(let k=0;k<6;k++)main.updateMessageBlock(main.chat.length-1,row);});
        verify(file,24);
        const format=await timed(async()=>{
            for(let k=0;k<12;k++)check(main.messageFormatting(row.mes,name,false,false,main.chat.length-1).includes(file+'-79'),'format output');
        });
        saveRound('render-'+file,i,{initial,more,buttons,editing,update,format});await settle();
    }

    async function stream(big,i){
        const file=big?'longStream':'shortStream';
        step('prepare-'+file+'-'+i);
        await open('seed');await settle();
        await seed(file);await open(file);await settle();verify(file);
        main.setOnlineStatus('Connected');
        const prompt=big?Array.from({length:96},(_,k)=>'第'+(k+1)+'段：'+plain.repeat(2)).join('\n\n'):'从石桥旁边的书店继续往前走。';
        const chunks=Array.from({length:big?72:24},(_,k)=>(k?'\n\n':'')+'第'+(k+1)+'站，'+(big?'**走进书店**，*轻轻翻开书页*。'+plain:plain));
        const expected=chunks.join('');
        const input=document.getElementById('send_textarea');
        input.value=prompt;
        const nativeFetch=window.fetch;
        const parts=[],gaps=[];
        let requested=0,firstTick=0,lastTick=0,finalMs=0,arrival=0,k=0,ended=false,seen=0;
        const tick=()=>{seen++};
        eventSource.on(event_types.STREAM_TOKEN_RECEIVED,tick);
        const enc=new TextEncoder();
        const raf=()=>{
            if(ended)return;
            const t=now();
            if(lastTick)gaps.push(round(t-lastTick));
            lastTick=t;requestAnimationFrame(raf);
        };
        window.fetch=async function(req,opt){
            const path=new URL(typeof req==='string'?req:req.url||String(req),location.href).pathname;
            if(!path.endsWith('/generate'))return nativeFetch.call(this,req,opt);
            check(!requested&&path==='/api/backends/chat-completions/generate','unexpected request');
            requested=now();
            const data=JSON.parse(opt.body);
            check(data.stream===true&&data.messages?.length>0,'no streaming request');
            const processor=main.streamingProcessor;
            check(!!processor,'no stream processor');
            const original=processor.onProgressStreaming;
            processor.onProgressStreaming=async function(id,text,isFinal){
                const t=now();
                try{return await original.call(this,id,text,isFinal);}
                finally{
                    const height=box.scrollHeight;
                    check(height>0,'stream layout');
                    if(!isFinal) {
                        parts.push({chars:text.length,ms:round(now()-t)});
                        if(!firstTick)firstTick=now();
                    }else finalMs=round(now()-t);
                }
            };
            step('sse-'+file+'-'+i);
            return new Response(new ReadableStream({async pull(c){
                await sleep(40);
                if(k===chunks.length){c.enqueue(enc.encode('data: [DONE]\n\n'));c.close();ended=true;return;}
                if(k===0){arrival=now();requestAnimationFrame(raf);}
                c.enqueue(enc.encode('data: '+JSON.stringify({choices:[{delta:{content:chunks[k++]},index:0}]})+'\n\n'));
            }}),{headers:{'Content-Type':'text/event-stream'}});
        };
        step('generate-'+file+'-'+i);
        const start=now();
        try {await main.Generate('normal');}
        finally {ended=true;window.fetch=nativeFetch;eventSource.removeListener(event_types.STREAM_TOKEN_RECEIVED,tick);}
        const end=now();
        await settle();
        check(requested&&arrival&&firstTick&&seen===chunks.length&&main.chat.at(-1)?.mes===expected,'replay '+[!!requested,!!arrival,seen,parts.length,main.chat.length,main.chat.at(-1)?.mes?.length,expected.length].join('/'));
        check(last()?.textContent.includes('第'+chunks.length+'站') && main.chat.at(-2).is_user,'final text');
        check(parts.length>chunks.length/2&&gaps.length>0,'few updates '+parts.length);
        saveRound('stream-'+(big?'long':'short'),i,{chunks:chunks.length,prompt:prompt.length,chars:expected.length,prepare:round(requested-start),first:round(firstTick-arrival),total:round(end-start),finalMs,parts,gaps});
    }

    async function panel(i) {
        step('panels-'+i);
        await open('plain');await settle();verify('plain');
        const messages=[...rows()];
        const insert=(row,k)=>{
            const frame=document.createElement('iframe');
            frame.style.cssText='display:block;width:100%;height:220px;border:none';
            frame.srcdoc='<body><strong>Sample panel '+k+'</strong><div>'+plain.repeat(5)+'</div><button>OK</button></body>';
            const wrap=document.createElement('div');
            wrap.className='TH-render';
            wrap.style.minHeight='220px';
            wrap.append(frame);row.querySelector('.mes_text').append(wrap);
            return wrap;
        };
        const ready=wrap=>!!wrap.querySelector('iframe')?.contentDocument?.querySelector('button');
        const begin=now();
        const list=messages.map(insert);
        box.scrollTop=box.scrollHeight;
        for(let j=0;j<90&&!ready(list[11]);j++)await frame();
        check(ready(list[11]),'last panel');
        const lastReady=round(now()-begin);
        await sleep(420);await settle();
        const active=list.filter(ready).length;
        const registered=list.filter(w=>w.hasAttribute('data-tt-runtime-slot-id')).length;
        const from=now();list[0].scrollIntoView({block:'center',behavior:'instant'});
        for(let j=0;j<120&&!ready(list[0]);j++)await frame();
        check(ready(list[0]),'first panel restored');
        const returnMs=round(now()-from);
        for(let n=0;n<3;n++){
            list[0].remove();
            list[0]=insert(messages[0],0);
            await settle();
        }
        await sleep(250);
        check(ready(list[0]),'replacement failed');
        await open('seed');await settle();
        check(!box.querySelector('.TH-render iframe'),'panels not cleared');
        saveRound('panels',i,{active,registered,lastReady,returnMs});
    }
    async function candidates(i) {
        step('candidates-'+i);
        await open('plain');await settle();verify('plain');
        const {SWIPE_SOURCE,SWIPE_DIRECTION}=await load('scripts/constants.js');
        const choose=n=>main.swipe(null,n?SWIPE_DIRECTION.RIGHT:SWIPE_DIRECTION.LEFT,{source:SWIPE_SOURCE.SWIPE_PICKER,forceMesId:79,forceSwipeId:n,forceDuration:0,repeated:false});
        const first=await timed(()=>choose(0));await settle();
        check(main.chat.at(-1).mes==='alternate'&&last().textContent.includes('alternate'),'swipe to first');
        const back=await timed(()=>choose(1));await settle();verify('plain');
        saveRound('swipe',i,{first,back});
    }
    async function optional(key,fn,count){
        try{for(let i=-1;i<count;i++)await fn(i);}
        catch(e){out.tests[key+'Error']=String(e).slice(0,135);delete out.measures[key];}
    }
    async function characters(){
        const other='Second';
        const r=await fetch('/api/characters/create',{method:'POST',headers:main.getRequestHeaders(),body:JSON.stringify({ch_name:other,first_mes:'Second sample',description:'Synthetic'})});
        check(r.ok,'second character');
        const otherAvatar=(await r.text()).trim();
        await main.getCharacters();
        const rid=()=>main.characters.findIndex(c=>c.avatar===avatar);
        const oid=()=>main.characters.findIndex(c=>c.avatar===otherAvatar);
        check(oid()>=0&&rid()>=0,'two sample records');
        await open('plain');await settle();verify('plain');
        for(let i=-1;i<trials;i++){
            step('characters-'+i);
            await main.selectCharacterById(oid());await settle();
            check(last().textContent.includes('Second sample'),'second greeting');
            const sample=await navigate('plain',()=>main.selectCharacterById(rid()));
            const refresh=await timed(()=>main.getOneCharacter(avatar));
            verify('plain');
            check(main.getCurrentChatId()==='plain','selection lost');
            saveRound('characters',i,{...sample,refresh});
        }
    }
    for(let i=-1;i<trials;i++){
        const files=i%2===0?['rich','plain','long']:['long','plain','rich'];
        for(const file of files) await history(file,i);
    }
    for(let i=-1;i<streams;i++){
        for(const big of i%2===0?[true,false]:[false,true])await stream(big,i);
    }
    out.tests={savedAndReloaded:true,alternate:73,first:501+trials,streamTextEqual:true};
    await optional('panels',panel,settings.extras);
    await optional('swipe',candidates,settings.extras);
    try{await characters();}catch(e){out.tests.charactersError=String(e).slice(0,135);delete out.measures.characters;}
    if(vt){
        const host=window.__TAURITAVERN_EMBEDDED_RUNTIME__;
        const {getTauriTavernSettings}=await load('tauri-bridge.js');
        const cfg=await getTauriTavernSettings();
        out.host={profile:cfg.embedded_runtime_profile,chatVirtualization:cfg.chat_virtualization_enabled,
            stored:localStorage.getItem('tt:embeddedRuntimeProfile'),runtime:host?.profile??null};
        // Isolate a missing startup listener only after all stock comparisons are finished.
        // These diagnostics never enter the measured panel rows.
        if(host && out.measures.panels?.every(row=>row.registered===0)){
            step('diagnose-host-only');
            try {
                const {installChatEmbeddedRuntimeAdapters}=await load('tauri/main/adapters/embedded-runtime/chat-embedded-runtime-adapter.js');
                const before=out.measures.panels;
                const adapter=installChatEmbeddedRuntimeAdapters({manager:host});
                out.measures.panels=[];
                try{
                    await panel(0);
                    const {active,registered}=out.measures.panels[0];
                    out.host.diagnosticRebind={active,registered};
                }finally{out.measures.panels=before;adapter?.dispose?.();}
            } catch(e) {out.host.diagnosticError=String(e).slice(0,90);}
        }
    }
    return out;
}
