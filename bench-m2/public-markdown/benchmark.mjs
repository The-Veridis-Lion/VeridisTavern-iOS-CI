import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import fs from 'node:fs';
import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

export function pageReadiness(acceptOnboarding) {
    const stage = globalThis.__TAURITAVERN_STARTUP_STAGE__;
    const documentReady = ['loading', 'interactive', 'complete'].includes(document.readyState) ? document.readyState : 'other';
    const visible = document.visibilityState === 'visible';
    const nativeIos = globalThis.__TAURITAVERN_HOST__?.platform === 'ios';
    const invokeReady = typeof (globalThis.__TAURI__?.core ?? globalThis.__TAURI_INTERNALS__)?.invoke === 'function';
    const assetsReady = globalThis.__TAURI_RUNNING__ === true && typeof globalThis.SillyTavern?.getContext === 'function';
    const appFull = stage === 'full' && !document.querySelector('#tt-startup-status-overlay');
    const startupFailed = Boolean(document.querySelector('#tt-startup-failure'));
    const dialog = document.querySelector('dialog.popup[open]');
    const onboarding = Boolean(dialog?.querySelector('.popup-content .onboarding #onboarding_ui_language_select') &&
        dialog.querySelector('textarea.popup-input'));
    let acceptedOnboarding = false;
    if (acceptOnboarding && onboarding && stage === 'full' && !appFull && !startupFailed &&
        documentReady === 'complete' && visible && nativeIos && invokeReady && assetsReady) {
        const button = dialog.querySelector('button.popup-button-ok[data-result="1"]:not(:disabled)');
        if (button?.getClientRects().length) {
            button.click();
            acceptedOnboarding = true;
        }
    }
    return { documentReady, visible, nativeIos, invokeReady, assetsReady, appFull, startupFailed,
        stage: ['shell', 'core', 'full'].includes(stage) ? stage : 'unknown', onboarding, acceptedOnboarding };
}

// Only generated text and default app assets. No chat import or network requests.
async function measure(optimized, update, phase=0, modern=false, lastShift=0) {
    const asset = p => new URL('/' + p, location.href).href;
    const app = await import(asset('script.js'));
    const {createBlockContent} = await import(asset('scripts/tauri/message/block-content.js'));
    if (CSS.supports('content-visibility','auto')!==modern || globalThis.__TAURITAVERN_HOST__?.platform !== 'ios') throw Error('device');
    const chat = document.querySelector('#chat'), editor = document.querySelector('#send_textarea');
    const row = document.createElement('div');
    row.className = 'mes'; row.setAttribute('is_user','false');
    row.innerHTML = '<div class="mes_block"><div class="mes_text tt-ios-stream-body"></div></div>';
    const live = row.querySelector('.mes_text');
    chat.appendChild(row);
    editor.classList.add('tt-ios-stream-editor');
    const content = createBlockContent();
    const fmt = s => app.messageFormatting(s,'Demo',false,false,undefined);
    const clock=()=>performance.now(), sleep=ms=>new Promise(r=>setTimeout(r,ms));
    const frame=()=>new Promise(r=>requestAnimationFrame(()=>r(clock())));
    const lines = Array.from({length:240},(_,i)=> '第'+(i+1)+'站，海边的列车从灯塔前经过。' +
        (i%3===1 ? '青色':'蓝色') + '车厢映着清晨的微光。“下一站就是港口了。”旅客收起地图，窗外是一望无际的海岸线。');
    const raw=lines.join('\n\n'), alt=raw.replaceAll('青色','绿色');
    const sd=globalThis.showdown;
    const standard=sd.subParser('hashHTMLBlocks');
    const selected=standard;
    if(modern)throw Error('unexpected WebKit');
    // Normal text, a real opener, and a plugin observing the two helpers.
    // Count the specific search call, not elapsed time, before warm-up.
    const scanChecks=[];
    const probeBlocks=text=>selected(text,{},{
        converter:{_dispatch:(_n,t)=>t},gHtmlBlocks:[],
    });
    const search=String.prototype.search;
    try {
        let count=0;
        String.prototype.search=function(r){
            if(r instanceof RegExp && r.source.startsWith('^ {0,3}(<'))count++;
            return search.apply(this,arguments);
        };
        if(probeBlocks('plain prose')!=='plain prose')throw Error('plain prose');
        scanChecks.push(count);
        if(!probeBlocks('   <DiV>demo</DiV>').includes('¨K0K'))throw Error('positive opener');
    } finally {String.prototype.search=search;}
    for(const name of ['regexIndexOf','isString']){
        const saved=Object.getOwnPropertyDescriptor(sd.helper,name);
        let reads=0;
        try{
            Object.defineProperty(sd.helper,name,{configurable:true,get(){reads++;return saved.value;}});
            probeBlocks('plain prose');
        }finally{Object.defineProperty(sd.helper,name,saved);}
        scanChecks.push(reads);
    }
    if(scanChecks.join(',')!=='0,34,36')throw Error('block probe '+scanChecks.join(','));
    const stock=sd.subParser('unhashHTMLSpans');
    const chosen=stock;
    // Confirm G3's other installed paths before timing.
    const testGlobals={converter:{_dispatch:(_,text)=>text},gHtmlSpans:['<q>','</q>']};
    const replaceCount=(key,input,expect)=>{
        const fn=sd.subParser(key);
        const original=String.prototype.replace;
        let calls=0;
        try{
            String.prototype.replace=function(...args){calls++;return original.apply(this,args)};
            if(fn(input,{},testGlobals)!==expect) throw Error('probe output');
        }finally{String.prototype.replace=original;}
        return calls;
    };
    const calls=[replaceCount('encodeAmpsAndAngles','station','station'),
        replaceCount('unhashHTMLSpans','\u00a8C0Cx\u00a8C1C','<q>x</q>')];
    if(calls.join(',')!==(modern?'4,2':'0,0'))throw Error('unexpected installed path '+calls.join(','));
    // Run the same listener probes against the bundled parser in both apps.
    const pluginReads=[];
    for(const [stage,fields] of [['anchors',['ghMentions']],
        ['italicsAndBold',['literalMidWordUnderscores','literalMidWordAsterisks']],
        ['underline',['literalMidWordUnderscores']],['encodeBackslashEscapes',[]]]) {
        const c=new sd.Converter({underline:stage==='underline'});
        const name='escapeCharactersCallback';
        const saved=Object.getOwnPropertyDescriptor(sd.helper,name);
        let count=0;
        c.listen(stage+'.before',(_e,_t,_c,opts)=>{
            for(const k of fields)Object.defineProperty(opts,k,{configurable:true,get(){count++;return false;}});
            if(!fields.length)Object.defineProperty(sd.helper,name,{configurable:true,get(){count++;return saved.value;}});
        });
        c.listen(stage+'.after',()=>{pluginReads.push(count);});
        try{c.makeHtml('plain text');}
        finally{if(!fields.length)Object.defineProperty(sd.helper,name,saved);}
    }
    const c=new sd.Converter();
    c.listen('unhashHTMLSpans.before',(_e,_t,_c,_o,g)=>{
        for(const k of [0,1])Object.defineProperty(g.gHtmlSpans,k,{get(){pluginReads.push(k);return '<i></i>';}});
    });
    c.makeHtml('<b>first</b> <br/>');
    if(pluginReads.join(',')!=='1,2,1,2,0,1')throw Error('plugin read order '+pluginReads.join(','));
    let spanTime=0,spanCalls=0,spanCount=0,md=0,sanitize=0;
    const purify=globalThis.DOMPurify,clean=purify?.sanitize,make=app.converter.makeHtml;
    // A clean install normally has no selected avatar. Supply one in memory
    // so both apps take the actual per-character media-settings path.
    const {power_user}=await import(asset('scripts/power-user.js'));
    const {getCurrentEntityId}=await import(asset('scripts/chats.js'));
    const previous=app.this_chid;
    const fixture={name:'Demo',avatar:'synthetic-station.png',chat:'',data:{extensions:{}}};
    app.setCharacterId(app.characters.push(fixture)-1);
    if(getCurrentEntityId()!==fixture.avatar)throw Error('no synthetic selection');
    // Observe the stock lookup only during the preflight, never while timing.
    const allowed=power_user.external_media_allowed_overrides;
    let count=0;
    const policy=[];
    const descriptor=Object.getOwnPropertyDescriptor(allowed,'includes');
    const includes=allowed.includes;
    try {
        Object.defineProperty(allowed,'includes',{configurable:true,value:function(...args){
            if(args[0]===fixture.avatar)count++;
            return includes.apply(this,args);
        }});
        for(const html of ['<p>station <b>one</b></p>','<p>station <b>one</b><img alt="demo"></p>']){
            count=0;
            if(clean.call(purify,html,{MESSAGE_SANITIZE:true})!==html)throw Error('media markup');
            policy.push(count);
        }
    } finally {
        if(descriptor)Object.defineProperty(allowed,'includes',descriptor);
        else delete allowed.includes;
    }
    if(policy[1]!==policy[0]+1 || (policy[0]===0)!==optimized)throw Error('unexpected policy reads '+policy.join(','));
    sd.subParser('unhashHTMLSpans',function(...args){
        const t=clock();
        try{spanCalls++;spanCount+=args[2].gHtmlSpans.length;return chosen.apply(this,args)}
        finally{spanTime+=clock()-t;}
    });
    let segment=0,step=0;
    const segments=[];
    const finish=(kind,t)=>{
        const end=clock();
        if(segment)segments.push([step,segment,kind,t,end]);
        return end-t;
    };
    if(clean)purify.sanitize=function(...args){
        const t=clock();try{return clean.apply(this,args);}finally{sanitize+=finish(2,t);}
    };
    app.converter.makeHtml=function(...args){
        const t=clock();try{return make.apply(this,args);}finally{md+=finish(1,t);}
    };
    const stats={optimized,variant:optimized?2:0,calls,reuse:true,forced:[],frames:[],writes:[],keys:[],moves:[],same:0,kept:0,examined:0,visibility:[],ticks:[],requests:[]};
    const markVis=()=>stats.visibility.push([clock(),+document.hidden]);
    const originalFetch=globalThis.fetch;
    globalThis.fetch=function(url,...args){
        const path=typeof url==='string'?url:url?.url||'';
        const kind=path.includes('/settings/save')?1:path.includes('tokeniz')?2:0;
        const read=globalThis.__vtRead;
        const entry=[clock(),kind,0,read?.id??0,read?.at??0,Number(path.startsWith('ipc:')),Number(path.includes('pilot'))];stats.requests.push(entry);
        return originalFetch.call(this,url,...args).finally(()=>{entry[2]=clock()});
    };
    document.addEventListener('visibilitychange',markVis);
    markVis();
    const heartbeat=setInterval(()=>stats.ticks.push(clock()),50);

    const round=x=>Math.round(x*10)/10;
    async function write(n,probe){
        const t=clock();
        spanCalls=spanCount=spanTime=md=sanitize=0;
        step=n;segment=probe?0:1;
        const a=fmt(raw.slice(0,n)), u=clock();
        segment=0;
        content.prepare(live,[a])?.commit();
        segment=probe?0:2;
        const v=clock(), b=fmt(alt.slice(0,n)), w=clock();
        segment=0;
        const refs=probe?[...live.querySelectorAll('p')]:[];
        update(live,b);
        const z=clock();
        if(probe){
            const height=live.offsetHeight, end=clock();
            const goal=live.cloneNode(false);goal.innerHTML=b;
            if(!height||!refs.length||!live.isEqualNode(goal)) throw Error('mismatch');
            stats.same++;
            stats.examined+=refs.length;stats.kept+=refs.filter(p=>p.isConnected).length;
            stats.forced.push([n,round(z-w),round(end-z),round(end-t)]);
        } else stats.writes.push([n,round(u-t+w-v),round(v-u),round(z-w),round(z-t),round(t-begin),round(u-t),round(w-v),round(spanTime),spanCount,spanCalls,round(md),round(sanitize)]);
    }
    if(raw.length<12480)throw Error('length');
    for(const k of [800,6400,12000,3200,8600,10000,11760,11840,11920,12000,12080,12160,12240,12320]){
        await frame();await write(k,true);
    }
    chat.scrollTop=chat.scrollHeight;
    stats.ink=[];stats.positions=[];stats.calibration=[];stats.viewport=chat.clientHeight;
    for(const step of [0,-73,73]){
        if(step)chat.scrollTop+=step;
        await frame();await frame();await sleep(250);
        stats.calibration.push([Date.now(),Math.round(chat.scrollTop),Math.round(window.scrollY)]);
    }
    const begin=clock();stats.begin=begin;stats.wall=Date.now();
    const geometry=stats.geometry=[],undo=[];
    stats.fits=[];
    stats.fieldSizing=CSS.supports('field-sizing','content');
    let editing=-1;
    // Record numeric spans only. Keep the original input handler, timer IDs,
    // storage operation and debug call; never store their arguments.
    const spans=stats.draft=[];
    stats.lastShift=lastShift;
    const originalTimer=window.setTimeout, originalStorage=Storage.prototype.setItem, originalDebug=console.debug;
    let inDraft=false;
    const mark=(kind,when,t,fn,receiver,args)=>{
        const a=clock()-begin;
        try{return Reflect.apply(fn,receiver,args)}
        finally{spans.push([kind,when,t,a,clock()-begin])}
    };
    window.setTimeout=function(fn,ms,...args){
        if(editing===-1 || (ms!==200 && ms!==300) || typeof fn!=='function'){
            return Reflect.apply(originalTimer,this,arguments);
        }
        const when=editing,t=clock()-begin;
        return originalTimer.call(window,function(...values){
            inDraft=ms===300;
            try{return mark(ms,when,t,fn,this,values)}
            finally{inDraft=false}
        },ms,...args);
    };
    Storage.prototype.setItem=function(key){
        if(typeof key==='string' && key.endsWith('_userInput'))return mark(1,-1,-1,originalStorage,this,arguments);
        return Reflect.apply(originalStorage,this,arguments);
    };
    console.debug=function(label){
        if(label==='User Input -- ')return mark(2,-1,-1,originalDebug,this,arguments);
        return Reflect.apply(originalDebug,this,arguments);
    };
    undo.push(()=>{window.setTimeout=originalTimer;Storage.prototype.setItem=originalStorage;console.debug=originalDebug});
    const storage=Object.getOwnPropertyDescriptor(window,'localStorage');
    const jq=window.jQuery?.fn;
    const events=window.jQuery?.event;
    stats.inputMatch=[];
    if(typeof events?.handlers==='function'){
        const match=events.handlers;
        events.handlers=function(e,handlers){
            if(editing===-1 || this!==document || e.type!=='input' || e.target!==editor)
                return Reflect.apply(match,this,arguments);
            const at=clock(),queue=Reflect.apply(match,this,arguments),end=clock();
            stats.inputMatch.push([editing,at-begin,end-at,handlers.delegateCount,queue.length]);
            return queue;
        };
        undo.push(()=>{events.handlers=match});
    }
    stats.draftReaders=[Number(Boolean(storage?.configurable && storage.get)),Number(typeof jq?.val==='function')];
    if(stats.draftReaders[0]){
        Object.defineProperty(window,'localStorage',{...storage,get(){
            return inDraft?mark(3,-1,-1,storage.get,this,arguments):Reflect.apply(storage.get,this,arguments);
        }});
        undo.push(()=>Object.defineProperty(window,'localStorage',storage));
    }
    if(stats.draftReaders[1]){
        const val=jq.val;
        jq.val=function(...args){
            if(inDraft && !args.length && this[0]===editor)return mark(4,-1,-1,val,this,args);
            return Reflect.apply(val,this,args);
        };
        undo.push(()=>{jq.val=val});
    }
    for(const [idx,el] of [editor,chat].entries()){
        for(const [field,name] of ['scrollHeight','offsetHeight','clientWidth','offsetWidth'].entries()){
            if(Object.hasOwn(el,name))continue;
            let proto=Object.getPrototypeOf(el);
            while(proto&&!Object.hasOwn(proto,name))proto=Object.getPrototypeOf(proto);
            const get=proto&&Object.getOwnPropertyDescriptor(proto,name)?.get;
            if(!get)continue;
            Object.defineProperty(el,name,{configurable:true,get(){
                if(idx===0 && field===0 && editing!==-1 && editor.style.height==='1px')stats.fits.push(editing);
                const t=clock(),v=get.call(this);
                geometry.push([t-begin,clock()-t,idx,field,editing]);
                return v;
            }});
            undo.push(()=>{delete el[name]});
        }
    }
    const later=async due=>{await sleep(Math.max(0,begin+due-clock()));return begin+due;};
    let running=true;
    const monitor=(async()=>{
        let prev=begin;
        while(running){
            const end=await frame();
            stats.frames.push(round(end-prev));prev=end;
        }
    })();
    const edit=async when=>{
        const due=await later(when), t=clock();
        const before=Date.now();
        editing=when;
        const old=editor.value, got=clock();
        editor.value=old+'山';
        const set=clock();
        editor.dispatchEvent(new InputEvent('input',{bubbles:true,data:'山',inputType:'insertText'}));
        const sent=clock(),size=editor.value.length;editing=-1;
        const done=clock(), after=Date.now(),r1=await frame(),one=Date.now(),r2=await frame(),two=Date.now();
        stats.ink.push([size,when,before,after,one,two]);
        stats.keys.push([round(t-due),round(done-t),round(r1-due),round(r2-due),editor.value.length,size,round(when),got-t,set-got,sent-set,done-sent]);
    };
    let pending=null;
    const scrolled=()=>{
        if(!pending)return;
        pending.at=clock();
        pending=null;
    };
    chat.addEventListener('scroll',scrolled,{passive:true});
    const move=async when=>{
        const due=await later(when), t=clock(), top=chat.scrollTop, read=clock();
        if(pending) pending.merged=true;
        const ticket=pending={at:null,merged:false};
        chat.scrollTop=top-160;
        const done=clock(), r1=await frame(),r2=await frame(), pos=chat.scrollTop;
        stats.moves.push([round(t-due),round(r1-due),round(r2-due),round(top-pos),when,round(read-t),
            round(done-read),ticket.at==null?null:round(ticket.at-due),Number(ticket.merged),round(clock()-r2)]);
        stats.positions.push([when,top,pos,window.scrollY,chat.clientHeight]);
    };
    const times=[850,2500,4250,6000].map(x=>x+phase);
    stats.phase=phase;
    const actions=[...Array.from({length:36},(_,i)=>edit(320+i*185+(i===35?lastShift:0))),...times.map(move)];
    for(let j=0;j<78;j++){
        await later(100*j);
        await write(6320+80*j,false);
    }
    await Promise.all(actions);
    running=false;await monitor;
    stats.elapsed=round(clock()-begin);stats.endWall=Date.now();
    stats.segments=segments;
    for(const clear of undo)clear();
    stats.width=live.offsetWidth;
    stats.paragraphs=live.querySelectorAll('p').length;
    stats.seen=document.visibilityState==='visible';
    chat.removeEventListener('scroll',scrolled);
    clearInterval(heartbeat);
    globalThis.fetch=originalFetch;
    document.removeEventListener('visibilitychange',markVis);
    sd.subParser('unhashHTMLSpans',stock);
    if(clean)purify.sanitize=clean;
    app.converter.makeHtml=make;
    // Return only the generated formatting checks to the local job, outside the timed section.
    const checks=window.__vtXChecks=[];
    for(let n=6320;n<=12480;n+=80){
        checks.push(fmt(raw.slice(0,n)),fmt(alt.slice(0,n)));
        if(n%400===0)await frame();
    }
    stats.checked=checks.length;
    stats.finalEditor=[editor.offsetHeight,editor.scrollHeight,editor.value.length];
    if(!stats.fits.length)throw Error('no immediate height fit');
    if(sd.subParser('hashHTMLBlocks')!==selected)throw Error('block detector changed');
    stats.tagScan=scanChecks[0]===0;
    stats.scanChecks=scanChecks;
    sd.subParser('hashHTMLBlocks',standard);
    stats.pluginReads=pluginReads;
    stats.modern=modern;
    stats.policy=policy;
    if(getCurrentEntityId()!==fixture.avatar)throw Error('selection changed');
    // Separate from streaming: replay only the last formatted synthetic paragraph
    // set under both media settings. Compare every result, return only durations.
    const sample=checks.at(-1);
    const sanitizeOnce=()=>clean.call(purify,sample,{MESSAGE_SANITIZE:true,ADD_TAGS:['custom-style']});
    const reference=sanitizeOnce();
    const originalSetting=power_user.forbid_external_media;
    stats.sanitizeOnly=[];
    try{
        for(let i=0;i<8;i++){
            await frame();
            for(const flag of i%2?[false,true]:[true,false]){
                power_user.forbid_external_media=flag;
                const t=clock();
                const a=sanitizeOnce(),b=sanitizeOnce();
                const duration=clock()-t;
                if(a!==reference||b!==reference)throw Error('different plain prose');
                stats.sanitizeOnly.push([Number(flag),duration]);
            }
        }
    }finally{power_user.forbid_external_media=originalSetting;}
    app.setCharacterId(previous);
    app.characters.splice(app.characters.indexOf(fixture),1);
    const key=(await import(asset('scripts/user.js'))).getCurrentUserHandle()+'_userInput';
    if(editor.value!=='山'.repeat(36) || localStorage.getItem(key)!==editor.value)throw Error('draft mismatch');
    // After the timed workload and draft check, learn each prefix with its line wrap.
    stats.inkCal=[];stats.inkBoxes=[];
    for(let i=0;i<=36;i++){
        editor.value=String.fromCharCode(0x5c71).repeat(i);
        editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:String.fromCharCode(0x5c71)}));
        const start=Date.now();
        await frame();await frame();await sleep(600);
        const rect=editor.getBoundingClientRect();
        stats.inkCal.push([i,start,Date.now()]);
        stats.inkBoxes.push([i,innerWidth,innerHeight,rect.left,rect.top,rect.width,rect.height]);
    }
    row.remove();
    editor.value='';
    editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
    await sleep(500);
    if(localStorage.getItem(key)!=='')throw Error('draft clear mismatch');
    stats.draftOK=true;
    return stats;
}

function updater() {
    const proseTag = /^(?:p|q|b|i|u|s|em|span|strong|br|del|small|mark|sub|sup|blockquote|div)$/;

    function sameElement(a, b) {
        if (a.nodeType !== 1 || b.nodeType !== 1 || a.localName !== b.localName ||
            a.namespaceURI !== b.namespaceURI || a.attributes.length !== b.attributes.length) return false;
        for (const attr of a.attributes) {
            if (b.getAttribute(attr.name) !== attr.value) return false;
        }
        return true;
    }

    function syncProse(parent, source) {
        let before = parent.firstChild;
        let after = source.firstChild;
        while (before && after) {
            const left = before.nextSibling;
            const right = after.nextSibling;
            // Reuse text and passive containers only. A live card, control or
            // disclosure gets the same fresh subtree as a normal innerHTML write.
            if (before.nodeType === 3 && after.nodeType === 3) {
                if (before.data !== after.data) before.data = after.data;
            } else if (proseTag.test(before.localName) && sameElement(before, after) &&
                !before.matches('[contenteditable],.TH-render,.xiaobaix-iframe-wrapper,.tt-runtime-placeholder,.tt-runtime-ghost')) {
                syncProse(before, after);
            } else {
                parent.replaceChild(after, before);
            }
            before = left;
            after = right;
        }
        while (before) {
            const next = before.nextSibling;
            parent.removeChild(before);
            before = next;
        }
        while (after) {
            const next = after.nextSibling;
            parent.appendChild(after);
            after = next;
        }
    }

    function writeProse(surface, html) {
        const next = surface.cloneNode(false);
        next.innerHTML = html;
        syncProse(surface, next);
        return true;
    }
    return writeProse;
}
function pilot(socketPath, method, params, record) {
    return new Promise((resolve, reject) => {
        if(record)record[1]=performance.now();
        const socket = net.createConnection(socketPath);
        let pending = '';
        const timer = setTimeout(() => finish(Error('pilot-timeout')), 12000);
        function finish(error, result) {
            if(record&&!record[3]){record[3]=performance.now();record[4]=+!error;}
            clearTimeout(timer);
            socket.destroy();
            if (error) reject(error);
            else resolve(result);
        }
        socket.setEncoding('utf8');
        socket.once('connect', () => socket.write(JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }) + '\n'));
        socket.once('error', () => finish(Error('pilot-connection-error')));
        socket.once('end', () => finish(Error('pilot-incomplete-reply')));
        socket.on('data', chunk => {
            if(record&&!record[2])record[2]=performance.now();
            pending += chunk;
            // One batch contains six complete generated HTML replies of up to 12,480 input characters each.
            if (pending.length > 512 * 1024) return finish(Error('pilot-unexpected-reply-size'));
            const newline = pending.indexOf('\n');
            if (newline === -1) return;
            try {
                const data = JSON.parse(pending.slice(0, newline));
                if (data.error) return finish(Error('pilot-eval-error-' + Number(data.error.code)));
                if (data.jsonrpc !== '2.0' || data.id !== 1) return finish(Error('pilot-envelope'));
                finish(null, data.result);
            } catch {
                finish(Error('pilot-unexpected-reply'));
            }
        });
    });
}

// The diagnostic build writes wall, monotonic and display timestamps only.
// Read the immutable portion of the recorder after each replay has finished.
function displayTimes(container, start, end) {
    const raw=fs.readFileSync(container+'/tmp/vt-frames.bin');
    const count=raw.readDoubleLE(0);
    assert.ok(Number.isInteger(count) && count>0 && 8+72*count<=raw.length);
    const rows=[];
    for(let i=0; i<count; ++i) {
        const offset=8+72*i;
        const wall=raw.readDoubleLE(offset);
        if(wall<start-350 || wall>end+350)continue;
        rows.push(Array.from({length:9},(_,k)=>raw.readDoubleLE(offset+8*k)));
    }
    return rows;
}

async function record(udid,movie) {
    const proc=spawn('xcrun',['simctl','io',udid,'recordVideo','--codec=h264',movie],{stdio:['ignore','pipe','pipe']});
    let log='';
    const append=chunk=>{log+=chunk;};
    proc.stdout.on('data',append);
    proc.stderr.on('data',append);
    const closed=new Promise(resolve=>proc.once('close',resolve));
    for(let i=0;i<180 && !log.includes('Recording started') && proc.exitCode===null;i++)await delay(500);
    if(!log.includes('Recording started')){proc.kill('SIGINT');throw Error('capture start');}
    return async()=>{
        proc.kill('SIGINT');
        const timeout=setTimeout(()=>proc.kill('SIGKILL'),90000);
        try{await closed;}finally{clearTimeout(timeout);}
    };
}

function measureInk(movie,data,stateFile){
    const input=stateFile.replace('simulator.json','prefix.json');
    fs.writeFileSync(input,JSON.stringify([data]));
    const reader=stateFile.replace('simulator.json','g3-ink-reader');
    const script=fileURLToPath(new URL('./g3-ink-pixels.py',import.meta.url));
    const out=execFileSync('/bin/bash',['-o','pipefail','-c','"$1" "$2" | python3 "$3" "$4"','read',reader,movie,script,input],
        {encoding:'utf8',maxBuffer:4194304,timeout:180000});
    return JSON.parse(out)[0].inkResult;
}

async function runBlock(variant, stateFile) {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    assert.ok(state.bundleId === 'com.tauritavern.client' &&
        /^\/tmp\/vtios\.[a-zA-Z0-9]+\/tauri-pilot-com\.tauritavern\.client\.sock$/.test(state.pilotSocket), 'simulator-state');
    const rpc = (method, params) => pilot(state.pilotSocket, method, params);
    const evalMain = script => rpc('eval', { window: 'main', script });
    // Never replay a write. A busy web process can fail a read of the same pending result.
    const readOnly = async (script, stage) => {
        try { return await evalMain(script); }
        catch (e) {
            console.error('Read',variant,stage,e.message);
            await delay(500);
            return evalMain(script);
        }
    };
    const pong = await rpc('ping');
    assert.ok(pong?.status === 'ok' && pong.plugin_version === '0.8.1', 'pilot-version');
    const start = Date.now(), resolveBy = start + 240_000;
    let lastStage;

    let readiness;
    let onboardingAccepted = false;
    while (Date.now() < resolveBy) {
        const status = await evalMain(`(${pageReadiness.toString()})(${!onboardingAccepted})`).catch(() => null);
        if (status) {
            readiness = status;
            const label = [status.stage, !!status.onboarding, !!status.appFull].join('/');
            if (lastStage !== label) console.error('boot', Date.now() - start, label);
            lastStage = label;
        }
        if (status?.acceptedOnboarding === true) onboardingAccepted = true;
        if (status?.startupFailed || (status?.documentReady === 'complete' && status.visible &&
            status.nativeIos && status.invokeReady && status.assetsReady && status.appFull)) break;
        await delay(750);
    }
    if (!readiness?.appFull || readiness.startupFailed || readiness.documentReady !== 'complete' ||
        !readiness.visible || !readiness.nativeIos || !readiness.invokeReady || !readiness.assetsReady) {
        console.error('native-startup-phase', JSON.stringify({ ...readiness, onboardingAccepted }));
        throw Error(readiness?.startupFailed ? 'native-ios-startup-failed' : 'native-ios-app-not-ready');
    }
    const suffix=process.argv[5];
    const sampled=process.argv[6]==='trace';
    const traceFile=stateFile.replace('simulator.json','block'+suffix+'.json');
    const optimized=variant==='After';
    let inspector;
    if(sampled){
        const child=spawn('python3',[fileURLToPath(new URL('./profile.py',import.meta.url)),traceFile],{stdio:'inherit'});
        inspector=new Promise(resolve=>child.once('exit',resolve));
        for(let i=0;i<1200&&child.exitCode===null&&!fs.existsSync(traceFile.replace('.json','.ready'));i++)await delay(100);
    }
    const listing=execFileSync('xcrun',['simctl','spawn',state.udid,'launchctl','list'],{encoding:'utf8'}).split('\n');
    const tasks=pattern=>listing.filter(line=>/^\d+\s/.test(line.trim())&&pattern.test(line)).map(line=>line.trim().split(/\s/)[0]);
    const names=execFileSync('ps',['-axo','pid=,comm='],{encoding:'utf8'}).trim().split('\n');
    const systemTasks=pattern=>names.filter(line=>pattern.test(line)).map(line=>line.trim().split(/\s/)[0]);
    // Each hosted job boots only its test device. Some runtimes do not list XPC services in launchctl list.
    const nativeWeb=tasks(/WebKit\.WebContent/i);
    const web=nativeWeb.length?nativeWeb:systemTasks(/WebKit\.WebContent|\/WebContent$/i);
    const ids=[tasks(/UIKitApplication:com\.tauritavern\.client/)[0]||'0',...web,...tasks(/WebKit\.Networking/)];
    console.error('WebContent counters',web.length,'in launchctl',nativeWeb.length);
    const countFile=stateFile.replace('simulator.json','cpu.rows');
    const fd=fs.openSync(countFile,'w');
    const sampler=spawn(stateFile.replace('simulator.json','process-clock'),ids,{stdio:['pipe',fd,'inherit']});
    const pulse=setInterval(()=>sampler.stdin.write('.'),25);
    fs.closeSync(fd);
    const pair=[];
    const reversed=process.env.VT_PAIR_ORDER==='reverse';
    // One pair per installation. The two phases are reported separately.
    const schedule=reversed?[[35,65,false],[35,65,true]]:[[0,0,true],[0,0,false]];
    let stop;
    try {
    for(const [phase,shift,capture] of schedule){
        const movie=stateFile.replace('simulator.json','sample'+pair.length+'.mov');
        const mode='quiet';
        const quiet=mode==='quiet';
        const queries=[],anchors=[];
        async function calibrate(){
            for(let k=0;k<3;k++){
                const a=performance.now();
                const p=await evalMain('performance.now()');
                anchors.push([a,p,performance.now()]);
            }
        }
        const poll=async(ping)=>{
            const id=queries.length+1, entry=[id,0,0,0,0,-1,Number(ping)];
            queries.push(entry);
            if(ping){
                const pong=await pilot(state.pilotSocket,'ping',undefined,entry);
                assert.equal(pong.status,'ok');
                return null;
            }
            const page=await pilot(state.pilotSocket,'eval',{window:'main',script:
                '(()=>{ const at=performance.now();globalThis.__vtRead={id:'+id+',at};return [globalThis.__vtRead,globalThis.__vtXProbe]})()'},entry);
            assert.equal(page[0].id,id);entry[5]=page[0].at;
            return page[1];
        };
        if(pair.length)await delay(5000);
        if(capture){
            try{stop=await record(state.udid,movie);}
            catch{console.error('Video unavailable for round',pair.length);}
        }
        const recorded=Boolean(stop);
        await calibrate();
        const outside=[],rpcTimes=[];
        let last=Date.now();
        const beat=setInterval(()=>{const n=Date.now();if(n-last>80)outside.push([last,n]);last=n;},25);
        console.error("Starting phase",variant,phase,quiet);
        const started=await evalMain(`(()=>{
            globalThis.__vtRead=null;
            const task=globalThis.__vtXProbe={};
            const update=(${updater.toString()})();
            (${measure.toString()})(${optimized},update,${phase},${process.env.VT_IOS_SIM_DEVICE.endsWith('.iPhone-17')},${shift}).then(
                result=>{task.result=result;task.done=true},
                e=>{task.error=String(e).slice(0,160);task.done=true});
            return true;
        })()`);
        assert.equal(started,true);
        const startRead=performance.now();
        for(let i=0;i<100;i++){
            await delay(quiet && i===0 ? 46000 : 500);
            const send=Date.now();
            const ping=mode==='ping'&&performance.now()-startRead<16000;
            let job;
            try{job=await poll(ping)}catch(e){
                console.error('Read error',mode,e.message);
                await delay(500);
                job=await poll(ping);
            }
            rpcTimes.push([send,Date.now()]);
            if(!job?.done)continue;
            if(job.error)throw Error(job.error);
            if(stop){await stop();stop=null;}
            assert.equal(job.result.tagScan,true);
            assert.equal(job.result.ink.length,36);
            assert.equal(job.result.draftOK,true);
            assert.ok(job.result.seen && job.result.same===14 && job.result.checked===156 && job.result.keys.length===36 &&
                job.result.writes.length===78 && job.result.moves.length===4);
            clearInterval(beat);
            await calibrate();
            const checks=[];
            for(let offset=0;offset<156;offset+=6){
                const part=await readOnly('window.__vtXChecks.slice('+offset+','+(offset+6)+')','checks');
                assert.ok(part.length===6&&part.every(x=>typeof x==='string'&&x.length>0));
                checks.push(...part);
            }
            await evalMain('delete window.__vtXChecks');
            const ref=stateFile.replace('simulator.json','generated.json');
            if(!fs.existsSync(ref)){
                assert.ok(!optimized);
                fs.writeFileSync(ref,JSON.stringify(checks));
            }
            const expected=JSON.parse(fs.readFileSync(ref));
            job.result.match=checks.filter((t,i)=>expected[i]===t).length;
            assert.equal(job.result.match,156,'different HTML');
            console.error("Verified phase",variant,phase,job.result.match,job.result.calls);
            const reads=rpcTimes.filter(([a,b])=>b>=job.result.wall&&a<job.result.wall+job.result.elapsed);
            console.error('Reads in window, longest frame',reads.length,Math.max(...job.result.frames));
            const counters=fs.readFileSync(countFile,'utf8').split('\n').slice(0,-1).map(s=>JSON.parse(s))
                .filter(([t])=>t>=job.result.wall-180 && t<=job.result.endWall+180);
            const native=displayTimes(state.container,job.result.calibration[0][0],job.result.endWall);
            console.error('Native display samples',native.length);
            job.result.recorded=recorded;
            if(capture && !recorded)job.result.inkResult={code:8,points:[]};
            if(recorded){
                try{job.result.inkResult=measureInk(movie,job.result,stateFile);}
                catch{job.result.inkResult={code:7,points:[]};}
                const {code,points,frames}=job.result.inkResult;
                console.error('Recorded frame analysis',code,points.length,frames);
                if(fs.existsSync(movie))fs.unlinkSync(movie);
            }
            pair.push({...job.result,pass:pair.length,quiet,mode,queries,anchors,reads:reads.length,outside,rpcTimes,counters,web:web.length,native});
            // Keep just the verified numeric measurements, even if a subsequent install cannot launch.
            const file=process.env.PACKAGE_READS;
            const verified=fs.existsSync(file)?JSON.parse(fs.readFileSync(file)):[];
            verified.push(pair.at(-1));
            fs.writeFileSync(file,JSON.stringify(verified)+'\n');
            break;
        }
        clearInterval(beat);
    }
    assert.equal(pair.length,schedule.length);
    } finally {
    if(stop)await stop();
    clearInterval(pulse);
    sampler.stdin.end();
    if(sampled){
        fs.writeFileSync(traceFile.replace('.json','.stop'),'1');
        await inspector;
        const trace=fs.existsSync(traceFile)?JSON.parse(fs.readFileSync(traceFile)):{status:'absent'};
        for(const b of pair){
            b.clock=[trace.status,trace.skew];
            b.timeline=(trace.events||[]).filter(([a,z])=>z>=b.begin && a<=b.begin+b.elapsed);
        }
    }
    if(pair.length)fs.writeFileSync(process.env.PACKAGE_READS,JSON.stringify(pair)+'\n');
    }
    return pair;
}
const [op,variant,stateFile]=process.argv.slice(2);
if(op==='block'){
    const result=await runBlock(variant,stateFile);
    console.error('verified',result.map(r=>[r.optimized,r.match,r.elapsed,r.clock?.[0],r.timeline?.length,Math.max(...r.frames)]));
    console.log(JSON.stringify(result));
}
