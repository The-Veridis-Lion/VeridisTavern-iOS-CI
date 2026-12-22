// Four rendering variants in opposite orders in a new WKWebView. No TT profile.
import fs from 'node:fs';
const [out,input]=process.argv.slice(2);
const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r','');
const source=read(input);
const formatter=read(input.replace('tauri/message/block-content.js','util/showdown-patch.js'));
const register=read(new URL('./parser.js',import.meta.url));
const host=src=>src.slice(src.indexOf('const MORPH_OPTIONS')).replace('export function','function')+'\n return createBlockContent();';
const test=read(new URL('./benchmark.mjs',import.meta.url));
const measure=test.slice(test.indexOf('async function measure'),test.indexOf('function pilot('))
    .replace(/    const asset = [\s\S]*?    if \(CSS.supports/,'    if (CSS.supports')
    .replace('const content = createBlockContent();','const content = baseline(window.morphdom);')
    .replace('    const fmt = s => app.messageFormatting(s,\'Demo\',false,false,undefined);', `    const app={converter};
    const fmt=s=>DOMPurify.sanitize(app.converter.makeHtml(s.replace(/“[^”]*”/g,x=>'<q>'+x+'</q>')));`);
fs.writeFileSync(out+'/index.html',`<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1">
<style>
body{margin:0;color:#242424;font:17px/1.6 -apple-system,sans-serif}
#chat{height:82vh;overflow:auto;padding:12px;background:#f9f9f9}
#chat .mes .mes_text p{margin:0 0 .5em}
#chat .mes[is_user="false"] .mes_block .mes_text q{color:#375945;border-radius:6px;border:1px solid #e1dbda;box-shadow:0 1px 2px #0002}
textarea{width:94%;display:block;margin:auto;font:inherit}
</style>
<section id="chat"></section><textarea id="send_textarea"></textarea>
<script>window.done=v=>window.webkit.messageHandlers.done.postMessage(JSON.stringify(v));window.onerror=e=>done({error:String(e)})</script>
<script src="morphdom.js"></script><script src="showdown.js"></script><script src="purify.js"></script><script src="script.js"></script>`);
fs.writeFileSync(out+'/script.js',`
window.__TAURITAVERN_HOST__={platform:'ios'};
const converter=new showdown.Converter({simpleLineBreaks:true,tables:true,emoji:true});
function baseline(morphdom){${host(source)}}
${formatter.replace('export function','function')}
addShowdownPatch(window.showdown);
${register}
${measure}
(async()=>{
    const update=updater(), output=[];
    // Exercise both paths before measuring either. All prose is generated here.
    for(const fast of [false,true]) {
        const warm=await measure(fast,update,register);
        if(warm.match!==156 || warm.same!==14)throw Error('warmup');
    }
    window.webkit.messageHandlers.done.postMessage('warm');
    for(const mode of ['plain','phase','sample','flush']){
        for(const n of [0,1,1,0]){
            await new Promise(r=>setTimeout(r,500));
            window.__sampleRound=mode==='sample'?output.length%4:null;
            window.__flushProbe=mode==='flush';
            const b=await measure(Boolean(n),update,register,mode==='phase'?35:0);
            output.push({...b,mode,pass:output.length%2,outside:[],rpcTimes:[]});
        }
    }
    done(output);
})().catch(e=>done({error:String(e)+' at '+e.line}));`);
