import { blockBench } from './block-bench.mjs';
import { trialTagScan as control } from './control-scan.mjs';
import { trialTagScan as words } from './word-scan.mjs';
const early = words.toString().replace('            var q=p, c, k;', '            var initial=text.charCodeAt(p+1); if(initial===47 || (initial|32)===113) continue;'+' var q=p, c, k;');
if(early===words.toString())throw Error('prefix injection');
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

    const reverse=process.env.VT_PAIR_ORDER==='reverse';
    const ready=await evalMain(`(()=>{
        const out=window.__vtQueueTrial={};
        (${blockBench.toString()})(${reverse},[${control.toString()},${words.toString()},${early}]).then(
            data=>{out.rows=data},e=>{out.error=String(e).slice(0,120)});
        return true;
    })()`);
    assert.equal(ready,true);
    await delay(25000);
    for(let i=0;i<80;i++){
        const data=await readOnly('window.__vtQueueTrial','result');
        if(data.error)throw Error(data.error);
        if(data.rows){
            assert.equal(data.rows.length,144);
            for(const row of data.rows){
                assert.equal(row.times.length,3);
                assert.ok(row.count>=78 && row.searches.length===4);
            }
            const output=JSON.stringify(data.rows)+'\n';
            fs.writeFileSync(process.env.PACKAGE_READS,output);
            process.stdout.write(output);
            return;
        }
        await delay(1000);
    }
    throw Error('missing block timings');
}
await runBlock('G3',process.argv[4]);
