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
    const sameVars=(m,n)=>Object.entries(vars(n)).every(([k,v])=>m?.variables?.[k]===v);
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
    for(let i=0;i<150 && (!app.online_status||app.online_status==='no_connection');i++)await sleep(200);
    await sleep(1300);
    out.connected=Boolean(app.online_status && app.online_status!=='no_connection');
    check(ctx().mainApi==='openai' && ctx().chatCompletionSettings.custom_url===url &&
        ctx().chatCompletionSettings.chat_completion_source==='custom',21);
    const editor=document.querySelector('#send_textarea');
    const chat=document.querySelector('#chat');
    const frame=()=>new Promise(ok=>requestAnimationFrame(()=>ok(time())));
    let start=0,stream=0;
    const keys=out.keys=[],moves=out.moves=[];
    async function edit(i) {
        const due=start+380+i*315;
        await sleep(Math.max(0,due-time()));
        const at=time();
        editor.value+='山';
        editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:'山'}));
        const sent=time(),r1=await frame(),r2=await frame();
        keys.push([i,at-due,sent-at,r1-due,r2-due]);
    }
    async function scroll(i) {
        const due=start+2100+i*2700;
        await sleep(Math.max(0,due-time()));
        const at=time(),before=chat.scrollTop;
        chat.scrollTop=before-160;
        const sent=time(),r1=await frame(),r2=await frame();
        moves.push([i,at-due,sent-at,r1-due,r2-due,Math.round(before-chat.scrollTop)]);
    }
    let interaction;
    const receive=s=>{
        stream++;
        if(!start){
            start=time();out.first=start-out.generate;
            interaction=Promise.all([...Array.from({length:36},(_,i)=>edit(i)),...Array.from({length:4},(_,i)=>scroll(i))]);
        }
        out.last=time()-start;
    };
    step(22);
    editor.value=question;
    editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:question}));
    bus.on(types.STREAM_TOKEN_RECEIVED,receive);
    out.generate=time();
    try {await ctx().generate('normal');}finally{bus.removeListener(types.STREAM_TOKEN_RECEIVED,receive);}
    out.duration=time()-out.generate;out.stream=stream;
    step(23);
    if(interaction)await interaction;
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
