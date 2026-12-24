// The simulator and the Mac mock share this deterministic recipe.
// No PC data directories, supplied credentials or external model calls.
export function station() {
    const sentence='月台旁的时刻表换了一张，列车正沿海岸前进。候车室传来了广播，旅客把地图收进了背包。';
    const history=Array.from({length:81},(_,i)=>'Station-'+i+'-open '+sentence.repeat(40)+' Station-'+i+'-closed');
    const question='下一站在哪里？';
    const reply=Array.from({length:235},(_,i)=>'第'+(i+1)+'站，海边的列车从灯塔前经过。'+
        (i%3===1?'青色':'蓝色')+'车厢映着清晨的微光。“下一站就是港口了。”旅客收起地图，窗外是一望无际的海岸线。').join('\n\n');
    return {history,question,reply,model:'gpt-4o',temperature:0.75,top:0.875,limit:24576};
}

// A local-only renderer task. Transport and persistence are the installed app's.
export async function exercise(url, sample, state) {
    const {history,question,reply,model,temperature,top,limit}=sample;
    const out=state.report;
    const time=()=>Math.round(performance.now()),sleep=ms=>new Promise(ok=>setTimeout(ok,ms));
    const step=n=>{state.stage=n;out.steps.push([n,time()]);};
    const check=(ok,n)=>{if(!ok)throw {stage:n};};
    const app=await import(new URL('/script.js',location.href).href);
    const ctx=()=>window.SillyTavern.getContext();
    const bus=ctx().eventSource,types=ctx().eventTypes;
    const post=async(path,body,text=false)=>{
        const r=await fetch('/api/'+path,{method:'POST',headers:app.getRequestHeaders(),body:JSON.stringify(body)});
        if(!r.ok)throw {stage:state.stage,http:r.status};
        return text?r.text():r.json();
    };
    const A='VT Station A.01',B='VT Station B.01',C='VT Station C.01';
    const character='VTStation', user=ctx().name1||'User';
    step(1);
    const avatar=await post('characters/create',{ch_name:character,first_mes:'Arrival.'},true);
    check(avatar.endsWith('.png'),11);
    step(2);
    await app.getCharacters();
    check(app.characters.some(c=>c.avatar===avatar),12);
    const vars=n=>Object.fromEntries(Array.from({length:n},(_,i)=>['station_'+i,i+1]));
    const sameVars=(m,n)=>Object.entries(vars(n)).every(([k,v])=>m?.variables?.[k]===
        (n===32 && k==='station_0'?4001:v));
    const save=async(file,lines,n)=>{
        const header={user_name:'unused',character_name:'unused',chat_metadata:{integrity:'vt-'+n,variables:vars(n)}};
        const messages=lines.map((mes,i)=>({name:i%2?user:character,is_user:Boolean(i%2),is_system:false,
            send_date:'2026-01-01T00:00:00.000Z',extra:{},mes}));
        await post('chats/save',{avatar_url:avatar,file_name:file,chat:[header,...messages]});
    };
    const read=file=>post('chats/get',{avatar_url:avatar,file_name:file});
    const open=async(file,n)=>{
        const start=time();
        await app.openCharacterChat(file,avatar);
        out.opens.push([n,time()-start,app.chat.length,Number(app.getCurrentChatId()===file)]);
        check(app.getCurrentChatId()===file,13);
    };
    const originalB=Array.from({length:326},(_,i)=>'Ticket '+(i+1));
    step(3);await save(A,['Welcome.','Hello.'],1);
    step(4);await save(B,originalB,273);
    step(5);await save(C,history,32);
    step(6);await open(A,1);check(app.chat.length===2,16);
    let old=false, retained=false;
    const refresh=async id=>{
        if(id!==B)return;
        old=(await post('characters/get',{avatar_url:avatar})).chat===A;
        await app.getOneCharacter(avatar);
        retained=app.getCurrentChatId()===B;
    };
    step(7);
    bus.on(types.CHAT_CHANGED,refresh);
    try{await open(B,2);}finally{bus.removeListener(types.CHAT_CHANGED,refresh);}
    out.refresh=[old,retained];
    check(app.chat.length===326,17);
    step(8);
    await app.saveReply({type:'normal',getMessage:'Ticket confirmed.',swipes:['Alternative.']});
    await app.saveChatConditional();
    const goodB=rows=>rows.length===327 && rows.at(-1).mes==='Ticket confirmed.' &&
        rows.at(-1).swipes?.[1]==='Alternative.' && originalB.every((s,i)=>rows[i].mes===s);
    const original=await read(B);
    const prior=await read(A);
    out.bDisk=[original.length-1,goodB(original.slice(1)),sameVars(original[0]?.chat_metadata,273),
        prior.length===3 && prior.at(-1).mes==='Hello.'];
    step(9);
    await open(A,1);await open(B,2);
    out.bOpen=[goodB(app.chat),sameVars(app.chat_metadata,273),app.getCurrentChatId()===B];
    const jq=window.jQuery,ajax=jq.ajax,handlers=jq.event.handlers;
    let editing=-1;
    out.matchTimes=[];out.stages=[];out.counts=[];out.changed=false;
    jq.event.handlers=function(e,group){
        if(editing===-1 || this!==document || e.type!=='input' || e.target!==editor)
            return Reflect.apply(handlers,this,arguments);
        const t=time(),queue=Reflect.apply(handlers,this,arguments);
        out.matchTimes.push([editing,time()-t,group.delegateCount,queue.length]);
        return queue;
    };
    jq.ajax=function(options){
        const endpoint=typeof options==='string'?options:options?.url;
        if(typeof endpoint!=='string' || !endpoint.includes('/api/tokenizers/'))return Reflect.apply(ajax,this,arguments);
        const entry=[time(),0,Number(endpoint.includes('count-batch')),options?.data?.length||0,0];
        out.counts.push(entry);
        const p=Reflect.apply(ajax,this,arguments);
        const complete=ok=>{entry[1]=time();entry[4]=ok;};
        const done=data=>{
            complete(1);
            entry.push(data?.token_counts?.length??0,data?.fallback===false?0:data?.fallback===true?1:-1);
        };
        if(typeof p?.done==='function')p.done(done).fail(()=>complete(-1));
        else p?.then?.(done,()=>complete(-1));
        return p;
    };
    const listeners=['GENERATION_STARTED','GENERATION_AFTER_COMMANDS','MESSAGE_SENT',
        'CHAT_COMPLETION_PROMPT_READY','MESSAGE_RECEIVED','CHARACTER_MESSAGE_RENDERED','GENERATION_ENDED',
        'GENERATE_AFTER_DATA','USER_MESSAGE_RENDERED']
        .map((name,i)=>[types[name],(a,b,c)=>{
            const dry=i<2?c:i===3?a?.dryRun:i===7?b:undefined;
            out.stages.push([i,time(),typeof dry==='boolean'?Number(dry):-1]);
            if(name==='CHARACTER_MESSAGE_RENDERED' && app.chat.length===83){
                const local=ctx().variables.local;
                const was=Number(local.get('station_0'));
                local.set('station_0',4001);
                out.changed=was===1 && Number(local.get('station_0'))===4001;
            }
        }]);
    for(const [name,fn] of listeners)bus.on(name,fn);
    step(10);
    await open(C,3);
    check(app.chat.length===history.length && history.every((s,i)=>app.chat[i].mes===s),20);
    const settings=ctx().chatCompletionSettings;
    if(ctx().mainApi!=='openai')app.changeMainAPI('openai');
    Object.assign(settings,{chat_completion_source:'custom',custom_api_format:'openai_compat',
        custom_model:model,custom_url:url,stream_openai:true,openai_max_context:400000,
        openai_max_tokens:limit,temp_openai:temperature,top_p_openai:top,bypass_status_check:true});
    window.jQuery('#main_api').val('openai');
    window.jQuery('#custom_api_url_text').val(url);
    window.jQuery('#custom_model_id').val(model);
    window.jQuery('#chat_completion_source').val('custom');
    settings.max_context_unlocked=true;
    settings.n=1;
    document.querySelector('#api_button_openai').click();
    const listed=()=>[...document.querySelectorAll('.model_custom_select option')].some(o=>o.value===model);
    for(let i=0;i<150 && !listed();i++)await sleep(200);
    out.listed=listed();
    out.connected=Boolean(app.online_status && app.online_status!=='no_connection');
    check(ctx().mainApi==='openai' && ctx().chatCompletionSettings.custom_url===url &&
        ctx().chatCompletionSettings.chat_completion_source==='custom',21);
    const editor=document.querySelector('#send_textarea');
    const chat=document.querySelector('#chat');
    const frame=()=>new Promise(ok=>requestAnimationFrame(()=>ok(time())));
    let start=0,stream=0;
    const keys=out.keys=[],moves=out.moves=[];
    async function edit(i) {
        const due=start+6400+i*315;
        await sleep(Math.max(0,due-time()));
        const at=time(),tick=stream;
        editing=i;
        editor.value+='山';
        editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'山'}));
        editing=-1;
        const sent=time(),r1=await frame(),r2=await frame();
        keys.push([i,at-due,sent-at,r1-due,r2-due,tick]);
    }
    // Both applications run their unmodified frame callbacks. Only the
    // installed streaming implementation can cancel its own pending follow.
    const raf=window.requestAnimationFrame, cancel=window.cancelAnimationFrame;
    const goals=[80,106,132,159], follow=out.follow=goals.map((goal,i)=>({goal,i,tag:0,events:[]}));
    const stamp=()=>time()-start,readTop=()=>Math.round(chat.scrollTop);
    const gap=()=>Math.round(chat.scrollHeight-chat.clientHeight-chat.scrollTop);
    let trial=null,serial=0,lastBottom=null;
    const pending=new Map(),running=[];
    const desc=Object.getOwnPropertyDescriptor(Element.prototype,'scrollTop');
    const intercept=desc && !Object.hasOwn(chat,'scrollTop');
    if(intercept)Object.defineProperty(chat,'scrollTop',{
        configurable:true,get:desc.get,
        set(v){
            desc.set.call(this,v);
            if(trial)trial.events.push([3,stamp(),Math.round(v),readTop(),chat.scrollHeight,chat.clientHeight]);
        }
    });
    out.scrolls=[];
    const observe=()=>{
        if(!start)return;
        const t=stamp(),top=readTop(),distance=gap(),lock=Number(Math.abs(distance)>=5);
        if(!lock)lastBottom=[t,top,distance];
        if(trial)trial.events.push([1,t,top,distance,lock]);
        out.scrolls.push([t,stream,top,distance,chat.clientHeight]);
    };
    chat.addEventListener('scroll',observe,{passive:true});
    window.cancelAnimationFrame=function(id){
        const tag=pending.get(id);
        if(tag && trial)trial.events.push([4,stamp(),tag]);
        pending.delete(id);
        return cancel.call(this,id);
    };
    window.requestAnimationFrame=function(cb){
        if(typeof cb!=='function'||!/=>\s*doScroll\(\)/.test(Function.prototype.toString.call(cb)))
            return raf.call(this,cb);
        const tag=++serial;
        const id=raf.call(this,function(t){
            pending.delete(id);
            const item=trial;
            if(!item)return cb.call(this,t);
            const row=[2,stamp(),tag,readTop(),gap(),0];
            cb.call(this,t);
            row.push(readTop(),gap());
            item.events.push(row);
        });
        pending.set(id,tag);
        const item=follow.find(x=>!x.tag && stream>=x.goal && stream<x.goal+5);
        if(item && !trial){
            item.tag=tag;
            item.queuedAt=[stamp(),stream];
            running.push(Promise.resolve().then(()=>scroll(item)));
        }
        return id;
    };
    function prepareMove(){
        const item=follow.find(x=>x.goal===stream+3);
        if(!item || trial)return;
        item.pre=[stamp(),readTop(),gap()];
        // If another layout change broke follow mode, request an explicit
        // return first. Record the scroll delivery rather than assuming it.
        app.scrollChatToBottom();
        item.reset=[stamp(),readTop(),gap()];
    }
    // Synthetic contact on both arms. Travel is still the controlled
    // scrollTop assignment below, not a claim about UIKit touch delivery.
    function gesture(item,index,y){
        const event=new Event(['touchstart','touchmove','touchend'][index]);
        const point={identifier:0,clientY:y};
        Object.defineProperties(event,{
            touches:{value:index===2?[]:[point]},
            changedTouches:{value:[point]},
        });
        item.gesture.push([index,stamp(),y]);
        chat.dispatchEvent(event);
    }
    async function scroll(item){
        trial=item;
        const at=time(),tick=stream,before=chat.scrollTop;
        item.lastBottom=lastBottom;
        item.before=[stamp(),readTop(),gap(),tick];
        item.gesture=[];
        gesture(item,0,160);
        gesture(item,1,320);
        chat.scrollTop=before-160;
        item.applied=[stamp(),readTop(),gap()];
        const sent=time(),r1=await frame();
        item.frame1=[stamp(),readTop(),gap()];
        const r2=await frame();
        item.frame2=[stamp(),readTop(),gap()];
        moves.push([item.i,0,sent-at,r1-at,r2-at,Math.round(before-chat.scrollTop),tick]);
        gesture(item,2,-1);
        trial=null;
        app.scrollChatToBottom();
        item.jump=[stamp(),readTop(),gap()];
        await frame();await frame();
        item.returned=[stamp(),readTop(),gap()];
    }
    let interaction,bodyObserver,restoreQuery;
    out.body=[];out.scans=[];
    const getBody=()=>chat.querySelector('.mes[mesid="82"] .mes_text');
    const watchBody=()=>{
        const body=getBody();
        if(!body)return;
        if(!Object.hasOwn(body,'querySelector')){
            const query=body.querySelector;
            body.querySelector=function(selector){
                const kind=selector==='iframe, dialog, [contenteditable]'?1:selector==='.edit_textarea'?2:0;
                if(!kind)return Reflect.apply(query,this,arguments);
                const t=performance.now(),found=Reflect.apply(query,this,arguments);
                out.scans.push([stream,kind,performance.now()-t,Number(!!found)]);
                return found;
            };
            restoreQuery=()=>{delete body.querySelector;};
        }
        bodyObserver=new MutationObserver(()=>{
            out.body.push([time()-start,stream,body.childElementCount]);
        });
        bodyObserver.observe(body,{childList:true,subtree:true,characterData:true});
    };
    const receive=s=>{
        stream++;
        if(!bodyObserver)watchBody();
        if(!out.firstContent && typeof s==='string' && s.length)out.firstContent=time()-out.generate;
        if(!start){
            start=time();out.first=start-out.generate;
            interaction=Promise.all(Array.from({length:36},(_,i)=>edit(i)));
        }
        prepareMove();
        out.last=time()-start;
    };
    step(22);
    editor.value=question;
    editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:question}));
    bus.on(types.STREAM_TOKEN_RECEIVED,receive);
    out.generateWall=Date.now();out.generate=time();
    try {await ctx().generate('normal');}finally{
        bus.removeListener(types.STREAM_TOKEN_RECEIVED,receive);
        bodyObserver?.disconnect();
        restoreQuery?.();
    }
    out.duration=time()-out.generate;out.stream=stream;
    out.completeText=getBody()?.textContent?.replace(/\s/g,'')===reply.replace(/\s/g,'');
    step(23);
    if(interaction)await interaction;
    await Promise.all(running);
    for(const item of follow)if(!item.tag)moves.push([item.i,0,0,0,0,0,item.goal]);
    window.cancelAnimationFrame=cancel;
    window.requestAnimationFrame=raf;
    if(intercept)delete chat.scrollTop;
    chat.removeEventListener('scroll',observe);
    out.queued=serial;
    for(const [name,fn] of listeners)bus.removeListener(name,fn);
    jq.ajax=ajax;jq.event.handlers=handlers;
    await sleep(680);
    const key=(await import(new URL('/scripts/user.js',location.href).href)).getCurrentUserHandle()+'_userInput';
    out.draft=[editor.value.length,editor.value==='山'.repeat(36),localStorage.getItem(key)===editor.value];
    const goodC=rows=>rows.length===83 && history.every((s,i)=>rows[i]?.mes===s) &&
        rows[81]?.mes===question && rows[82]?.mes===reply;
    const result=await read(C);
    out.cDisk=[result.length-1,goodC(result.slice(1)),sameVars(result[0]?.chat_metadata,32)];
    step(24);
    await open(B,2);await open(C,3);
    out.cOpen=[goodC(app.chat),app.getCurrentChatId()===C,sameVars(app.chat_metadata,32)];
    const again=await read(B);
    out.bStill=goodB(again.slice(1));
    step(25);
    const api=globalThis.__TAURI__?.core ?? globalThis.__TAURI_INTERNALS__;
    const count=async text=>{
        const x=await api.invoke('encode_tokens',{dto:{model,text}});
        check(Number.isInteger(x.count)&&x.count===x.ids.length,26);
        return x.count;
    };
    out.tokens=[await count(history.join('\n')),await count(reply)];
    step(30);
}
