import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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
async function measure(optimized, update, register, phase=0) {
    const asset = p => new URL('/' + p, location.href).href;
    const app = await import(asset('script.js'));
    const {createBlockContent} = await import(asset('scripts/tauri/message/block-content.js'));
    if (CSS.supports('content-visibility','auto') || globalThis.__TAURITAVERN_HOST__?.platform !== 'ios') throw Error('device');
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
    const stock=sd.subParser('unhashHTMLSpans');
    let candidate;
    register((k,f)=>{if(k==='unhashHTMLSpans')candidate=f;});
    if(typeof stock!=='function'||typeof candidate!=='function')throw Error('parser');
    const chosen=optimized?candidate:stock;
    let spanTime=0,spanCalls=0,spanCount=0,md=0,sanitize=0;
    const purify=globalThis.DOMPurify,clean=purify?.sanitize,make=app.converter.makeHtml;
    sd.subParser('unhashHTMLSpans',function(...args){
        const t=clock();
        try{spanCalls++;spanCount+=args[2].gHtmlSpans.length;return chosen.apply(this,args)}
        finally{spanTime+=clock()-t;}
    });
    if(clean)purify.sanitize=function(...args){
        const t=clock();try{return clean.apply(this,args);}finally{sanitize+=clock()-t;}
    };
    app.converter.makeHtml=function(...args){
        const t=clock();try{return make.apply(this,args);}finally{md+=clock()-t;}
    };
    const stats={optimized,reuse:true,forced:[],frames:[],writes:[],keys:[],moves:[],same:0,kept:0,examined:0,visibility:[],ticks:[],requests:[]};
    const markVis=()=>stats.visibility.push([clock(),+document.hidden]);
    const originalFetch=globalThis.fetch;
    globalThis.fetch=function(url,...args){
        const path=typeof url==='string'?url:url?.url||'';
        const kind=path.includes('/settings/save')?1:path.includes('tokeniz')?2:0;
        const entry=[clock(),kind,0];stats.requests.push(entry);
        return originalFetch.call(this,url,...args).finally(()=>{entry[2]=clock()});
    };
    document.addEventListener('visibilitychange',markVis);
    markVis();
    stats.flush=[];
    const heartbeat=setInterval(()=>stats.ticks.push(clock()),50);

    const round=x=>Math.round(x*10)/10;
    async function write(n,probe){
        const t=clock();
        spanCalls=spanCount=spanTime=md=sanitize=0;
        const a=fmt(raw.slice(0,n)), u=clock();
        content.prepare(live,[a])?.commit();
        const v=clock(), b=fmt(alt.slice(0,n)), w=clock();
        const refs=probe?[...live.querySelectorAll('p')]:[];
        update(live,b);
        const z=clock();
        if(!probe && window.__flushProbe){
            const color=getComputedStyle(live.lastElementChild||live).color, c=clock();
            const h=live.offsetHeight, end=clock();
            if(!h||!color)throw Error('empty layout');
            stats.flush.push([n,c-z,end-c,z-begin]);
        }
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
    stats.viewport=chat.clientHeight;
    chat.scrollTop=chat.scrollHeight;
    if(window.__calibrate){
        stats.calibration=[];
        for(const step of [0,-73,73]){
            if(step)chat.scrollTop+=step;
            await frame();await frame();await sleep(250);
            stats.calibration.push([Date.now(),Math.round(chat.scrollTop),Math.round(window.scrollY)]);
        }
    }
    await sleep(300);
    const begin=clock();stats.begin=begin;stats.wall=Date.now();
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
        editor.value+='山';
        editor.dispatchEvent(new InputEvent('input',{bubbles:true,data:'山',inputType:'insertText'}));
        const size=editor.value.length;
        const done=clock(), r1=await frame(), r2=await frame();
        stats.keys.push([round(t-due),round(done-t),round(r1-due),round(r2-due),editor.value.length,size,round(when)]);
    };
    stats.positions=[];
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
        // Same synthetic movement in all four variants.
        chat.dispatchEvent(new Event('touchmove',{bubbles:true}));
        chat.scrollTop=top-160;
        const done=clock(), r1=await frame(),r2=await frame(), pos=chat.scrollTop;
        stats.positions.push([when,Math.round(top),Math.round(pos),Math.round(window.scrollY)]);
        stats.moves.push([round(t-due),round(r1-due),round(r2-due),round(top-pos),when,round(read-t),
            round(done-read),ticket.at==null?null:round(ticket.at-due),Number(ticket.merged),round(clock()-r2)]);
    };
    // Keep the four previous times. A separate set presses just before a
    // scheduled update. Never use these dates to make the scheduling decision.
    const times=[850,2500,4250,6000].map(x=>x+phase);
    stats.original=times.slice();
    if(window.__calibrate)times.push(...[1495,1995,3295,3795,4895,5495,6695,7295]);
    stats.phase=phase;
    // Same 78 incoming cumulative outputs. Use the host's own decision after
    // each event, including its time since the previous update completed.
    const sw=new Stopwatch(getStreamingRenderInterval({configuredFps:30,hidden:document.hidden}));
    stats.delivered=[];
    stats.yields=[];
    // An observer in each variant flags writes competing with a pending
    // gesture, even when the control continues writing immediately.
    const gate=pendingMove(chat);
    stats.atRisk=[];
    const actions=[...Array.from({length:36},(_,i)=>edit(320+i*185)),...times.map(move)];
    for(let j=0;j<78;j++){
        await later(100*j);
        if(j===35 && Number.isInteger(window.__sampleRound)){
            window.webkit.messageHandlers.done.postMessage('start'+window.__sampleRound);
        }
        const n=6320+80*j;
        stats.delivered.push([n,round(clock()-begin)]);
        sw.interval=getStreamingRenderInterval({configuredFps:30,hidden:document.hidden});
        await sw.tick(async()=>{
            if(gate.pending())stats.atRisk.push([j,round(clock()-begin)]);
            const deferred=window.__touchTrial && gate.beforeWrite();
            if(deferred){
                const t=clock();
                await deferred;
                stats.yields.push([j,round(t-begin),round(clock()-t)]);
            }
            await write(n,false);
        });
    }
    // A final whole-text projection ensures that a throttled last chunk is
    // visible. Record it separately, not as a scheduled preview.
    gate?.stop();
    stats.terminal=stats.writes.at(-1)?.[0]!==12480;
    if(stats.terminal)await write(12480,false);
    stats.finish=round(clock()-begin);
    stats.lastDOM=live.innerHTML.length;
    await Promise.all(actions);
    running=false;await monitor;
    stats.elapsed=round(clock()-begin);stats.endWall=Date.now();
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
    stats.match=0;
    for(let n=6320;n<=12480;n+=80){
        select(false);
        const a=fmt(raw.slice(0,n)), b=fmt(alt.slice(0,n));
        select(window.__guarded);
        sd.subParser('unhashHTMLSpans',candidate);
        if(a===fmt(raw.slice(0,n)))stats.match++;
        if(b===fmt(alt.slice(0,n)))stats.match++;
        sd.subParser('unhashHTMLSpans',stock);
        if(n%400===0)await frame();
    }
    row.remove();
    editor.value='';
    editor.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'deleteContentBackward'}));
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
function pendingMove(chat) {
    let pending = 0;
    let resolvePaint;
    function mark() {
        if (pending) return;
        pending = requestAnimationFrame(() => {
            pending = 0;
            const done = resolvePaint;
            if (done) setTimeout(done, 0);
        });
    }
    chat.addEventListener('touchmove', mark, { passive: true });
    return {
        pending() { return Boolean(pending); },
        beforeWrite() {
            if (!pending || document.hidden) return;
            return new Promise(resolve => {
                const finish = () => {
                    if (resolvePaint !== finish) return;
                    resolvePaint = undefined;
                    clearTimeout(limit);
                    resolve();
                };
                const limit = setTimeout(finish, 34);
                resolvePaint = finish;
            });
        },
        stop() {
            chat.removeEventListener('touchmove', mark);
            if (pending) cancelAnimationFrame(pending);
            resolvePaint?.();
        },
    };
}

function pilot(socketPath, method, params) {
    return new Promise((resolve, reject) => {
        const socket = net.createConnection(socketPath);
        let pending = '';
        const timer = setTimeout(() => finish(Error('pilot-timeout')), 12000);
        function finish(error, result) {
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
            pending += chunk;
            if (pending.length > 32768) return finish(Error('pilot-unexpected-reply-size'));
            const newline = pending.indexOf('\n');
            if (newline === -1) return;
            try {
                const data = JSON.parse(pending.slice(0, newline));
                if (data.jsonrpc !== '2.0' || data.id !== 1 || data.error) throw Error('pilot-unexpected-reply');
                finish(null, data.result);
            } catch {
                finish(Error('pilot-unexpected-reply'));
            }
        });
    });
}

async function runBlock(variant, stateFile) {
    const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
    assert.ok(state.bundleId === 'com.tauritavern.client' &&
        /^\/tmp\/vtios\.[a-zA-Z0-9]+\/tauri-pilot-com\.tauritavern\.client\.sock$/.test(state.pilotSocket), 'simulator-state');
    const rpc = (method, params) => pilot(state.pilotSocket, method, params);
    const evalMain = script => rpc('eval', { window: 'main', script });
    const pong = await rpc('ping');
    assert.ok(pong?.status === 'ok' && pong.plugin_version === '0.8.1', 'pilot-version');
    const resolveBy = Date.now() + 90_000;
    let readiness;
    let onboardingAccepted = false;
    while (Date.now() < resolveBy) {
        const status = await evalMain(`(${pageReadiness.toString()})(${!onboardingAccepted})`).catch(() => null);
        if (status) readiness = status;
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
    const parser=fs.readFileSync(new URL('./parser.js',import.meta.url),'utf8');
    let inspector;
    if(sampled){
        const child=spawn('python3',[fileURLToPath(new URL('./profile.py',import.meta.url)),traceFile],{stdio:'inherit'});
        inspector=new Promise(resolve=>child.once('exit',resolve));
        for(let i=0;i<380&&!fs.existsSync(traceFile.replace('.json','.ready'));i++)await delay(100);
    }
    const pair=[];
    for(const optimized of variant==='After'?[true,false]:[false,true]){
        if(pair.length)await delay(5000);
        const outside=[],rpcTimes=[];
        let last=Date.now();
        const beat=setInterval(()=>{const n=Date.now();if(n-last>80)outside.push([last,n]);last=n;},25);
        const started=await evalMain(`(()=>{
            const task=globalThis.__vtXProbe={};
            const update=(${updater.toString()})();
            ${parser}
            (${measure.toString()})(${optimized},update,register,${Number(suffix)>2?35:0}).then(
                result=>{task.result=result;task.done=true},
                e=>{task.error=String(e).slice(0,160);task.done=true});
            return true;
        })()`);
        assert.equal(started,true);
        for(let i=0;i<100;i++){
            await delay(500);
            const send=Date.now();
            const job=await evalMain('globalThis.__vtXProbe');
            rpcTimes.push([send,Date.now()]);
            if(!job?.done)continue;
            if(job.error)throw Error(job.error);
            assert.ok(job.result.seen && job.result.same===14 && job.result.match===156);
            pair.push({...job.result,pass:pair.length,outside,rpcTimes});
            break;
        }
        clearInterval(beat);
    }
    assert.equal(pair.length,2);
    if(sampled){
        fs.writeFileSync(traceFile.replace('.json','.stop'),'1');
        await inspector;
        const trace=fs.existsSync(traceFile)?JSON.parse(fs.readFileSync(traceFile)):{status:'absent'};
        for(const b of pair){
            b.clock=[trace.status,trace.skew];
            b.timeline=(trace.events||[]).filter(([a,z])=>z>=b.begin && a<=b.begin+b.elapsed);
        }
    }
    return pair;
}
const [op,variant,stateFile]=process.argv.slice(2);
if(op==='block'){
    const result=await runBlock(variant,stateFile);
    console.error('verified',result.map(r=>[r.optimized,r.match,r.elapsed,r.clock?.[0],r.timeline?.length,Math.max(...r.frames)]));
    console.log(JSON.stringify(result));
}else if(op==='compare'){
    const blocks=process.argv.slice(3).map(file=>JSON.parse(fs.readFileSync(file))).flat();
    assert.deepEqual(blocks.map(b=>+b.optimized),[0,1,1,0,1,0,0,1]);
    console.log(JSON.stringify(blocks));
}
