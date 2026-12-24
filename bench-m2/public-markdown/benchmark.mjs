import {station,exercise} from './long-chat.mjs';
import {mockStation} from './station-mock.mjs';
import path from 'node:path';
import {execFileSync,spawn} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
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

async function runBlock(variant, stateFile, bootstrap) {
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

    if(bootstrap)return;
    const profile=process.env.VT_TRACE_MODE==='trace';
    const file=stateFile.replace('simulator.json','trace-'+process.argv[5]);
    let inspector;
    if(profile){
        const child=spawn('python3',[fileURLToPath(new URL('./profile.py',import.meta.url)),file+'.json'],
            {stdio:['ignore','ignore','inherit']});
        inspector=new Promise(resolve=>child.once('exit',resolve));
        for(let i=0;i<1200&&child.exitCode===null&&!fs.existsSync(file+'.ready');i++)await delay(100);
    }
    try {
    const ready=await evalMain(`(()=>{
        const state=window.__vtLongChat={stage:0,report:{steps:[],opens:[]}};
        (${exercise.toString()})(${JSON.stringify(service.url)},(${station.toString()})(),state).then(
            ()=>state.done=true,e=>{state.failed=Number(e?.stage)||state.stage;state.http=Number(e?.http)||0;state.done=true;});
        return true;
    })()`);
    assert.equal(ready,true);
    const output=process.env.PACKAGE_READS;
    const prior=fs.existsSync(output)?JSON.parse(fs.readFileSync(output,'utf8')):[];
    assert.equal(prior.length,Number(process.argv[5])-1);
    const write=data=>{
        const row={variant,...data,server:service.metrics};
        fs.writeFileSync(output,JSON.stringify([...prior,row])+'\n');
        return row;
    };
    // No Pilot reads between this handshake and the post-generation wait.
    for(let i=0;i<300;i++){
        const hit=await readOnly('(()=>{const s=window.__vtLongChat;return s.done?[-1,s.failed||0]:s.point||[]})()','target');
        if(hit.length){
            if(hit[0]===-1){
                write(await readOnly('window.__vtLongChat','failed-target'));
                throw Error('no visible start point '+hit[1]);
            }
            assert.ok(hit.length===2 && hit.every(Number.isSafeInteger));
            fs.writeFileSync(process.env.G16_GO+'.xy',hit.join(' '));
            console.error('HID point',...hit);
            assert.equal(await evalMain('window.__vtLongChat.armed=true'),true);
            break;
        }
        await delay(600);
    }
    await delay(75000);
    let lastStageSeen=-1,errors=0;
    for(let n=0;n<120;n++){
        let data;
        try { data=await evalMain('window.__vtLongChat');errors=0; }
        catch{if(++errors>3)throw Error('lost page');await delay(5000);continue;}
        if(!data)throw Error('lost test state');
        if(lastStageSeen!==data.stage){
            lastStageSeen=data.stage;
            console.error('Stage',data.stage,'server',service.metrics.lists,service.metrics.posts,service.metrics.frames);
            write(data);
        }
        if(data.done){
            if(profile){
                fs.writeFileSync(file+'.stop','1');
                await inspector;
                const trace=fs.existsSync(file+'.json')?JSON.parse(fs.readFileSync(file+'.json')):{status:'absent'};
                const lo=data.report.generate,hi=lo+data.report.duration;
                data.trace={status:trace.status,skew:trace.skew,events:(trace.events||[]).filter(([a,b])=>b>=lo&&a<=hi)};
                console.error('Numeric timeline',variant,data.trace.status,data.trace.events.length);
            }
            const sample=station(),folder=path.join(nativeRoot,'data','default-user','chats');
            const files=fs.readdirSync(folder,{recursive:true}).filter(p=>p.endsWith('.jsonl'));
            function read(name){
                const match=files.filter(file=>path.basename(file)==='VT Station '+name+'.01.jsonl');
                if(match.length!==1)return [];
                return fs.readFileSync(path.join(folder,match[0]),'utf8').trim().split('\n').map(row=>JSON.parse(row));
            }
            const disk=['A','B','C'].map(name=>read(name));
            const variableMatch=(rows,n)=>Array.from({length:n},(_,i)=>
                rows[0]?.chat_metadata?.variables?.['station_'+i]===(n===32 && i===0?4001:i+1)).every(Boolean);
            data.disk={rows:disk.map(x=>x.length-1),
                otherUnchanged:disk[0].length===3 && disk[0].at(-1).mes==='Hello.',
                b:disk[1].at(-1)?.mes==='Ticket confirmed.' && disk[1].at(-1)?.swipes?.[1]==='Alternative.',
                bVars:variableMatch(disk[1],273),
                c:disk[2].at(-1)?.mes===sample.reply && disk[2].at(-2)?.mes===sample.question,
                history:sample.history.every((s,i)=>disk[2][i+1]?.mes===s),cVars:variableMatch(disk[2],32)};
            process.stdout.write(JSON.stringify(write(data))+'\n');
            const {report:r,disk:d}=data,m=service.metrics;
            const requireCheck=(ok,id)=>{if(!ok)throw Error('generated fixture '+id);};
            requireCheck(!data.failed && data.stage===30,'stage '+data.stage+'/'+data.failed+'/'+data.http);
            requireCheck(r.refresh.every(Boolean) && r.bDisk[0]===327 && r.bDisk.slice(1).every(Boolean)
                && r.bOpen.every(Boolean) && r.bStill,'B original');
            requireCheck(r.cDisk[0]===83 && r.cDisk.slice(1).every(Boolean) && r.cOpen.every(Boolean),'C original');
            requireCheck(d.rows.join(',')==='2,327,83' && Object.values(d).every(Boolean),'disk');
            requireCheck(r.connected && m.posts===1 && m.lists>0 && m.stream && m.params.every(Boolean),'transport');
            requireCheck(m.ordered && m.short && m.present===81 && m.roles===81 && r.tokens[0]>=70000 && r.tokens[1]>=5000,'context');
            requireCheck(r.keys.length===36 && r.stream>1 && r.draft.slice(1).every(Boolean),'interaction');
            requireCheck(m.once && r.changed && r.listed && r.matchTimes.length===36,'callbacks');
            requireCheck(r.completeText && r.body.length>0 && r.firstContent>0,'visible message content');
            requireCheck(r.queued>0 && r.drag.every(a=>a.every(Number.isFinite)),'drag schema');
            const trusted=k=>r.drag.filter(a=>a[0]===k && a[3]===1 && a[2]>0 && a[2]<r.stream).length;
            console.error('Document and chat during stream',...[6,7,8,10,11,12].map(trusted));
            console.error('Verified synthetic chat files, stream and requests');
            return;
        }
        await delay(3500);
    }
    throw Error('incomplete long-chat exercise');
    } finally {
        if(profile){
            fs.writeFileSync(file+'.stop','1');
            await inspector;
        }
    }
}

const service=await mockStation();
let nativeRoot;
try{
    // Fresh CI simulator only. Use the same loopback origin fixture as the original
    // iOS replay. Nothing carries over to a product package or another install.
    const file=process.argv[4],state=JSON.parse(fs.readFileSync(file,'utf8'));
    const variant=process.argv[3];
    state.container=execFileSync('xcrun',['simctl','get_app_container',state.udid,state.bundleId,'data'],{encoding:'utf8'}).trim();
    await runBlock(variant,file,true);
    await delay(1800);
    const roots=fs.readdirSync(state.container,{recursive:true}).filter(f=>path.basename(f)==='safe-mode.json')
        .map(f=>path.dirname(path.join(state.container,f))).filter(f=>fs.existsSync(path.join(f,'data')));
    assert.equal(roots.length,1);
    nativeRoot=roots[0];
    const sim=(...args)=>execFileSync('xcrun',['simctl',...args],{
        env:{...process.env,SIMCTL_CHILD_XDG_RUNTIME_DIR:path.dirname(state.pilotSocket),SIMCTL_CHILD_RUST_LOG:'warn'}});
    sim('terminate',state.udid,state.bundleId);
    const dir=path.join(nativeRoot,'security');
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'user-endpoint-grants.json'),JSON.stringify([new URL(service.url).origin]));
    sim('launch',state.udid,state.bundleId);
    for(let i=0;i<120;i++){
        try{if((await pilot(state.pilotSocket,'ping'))?.status==='ok')break;}catch{}
        await delay(500);
    }
    await runBlock(variant,file,false);
} finally { service.close(); }
