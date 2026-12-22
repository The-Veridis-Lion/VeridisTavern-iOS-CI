// Four rendering variants in opposite orders in a new WKWebView. No TT profile.
import fs from 'node:fs';
const [out,input]=process.argv.slice(2);
const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r','');
const source=read(input);
const patch=read(new URL('./x-equal-p.patch',import.meta.url));
const hunk=patch.split(/^@@ .*@@.*\n/m)[1].trimEnd().split('\n');
const part=exclude=>hunk.filter(l=>l[0]!==exclude).map(l=>l.slice(1)).join('\n');
if(!source.includes(part('+')))throw Error('TT version');
const host=src=>src.slice(src.indexOf('const MORPH_OPTIONS')).replace('export function','function')+'\n return createBlockContent();';
const test=read(new URL('./benchmark.mjs',import.meta.url));
const measure=test.slice(test.indexOf('async function measure'),test.indexOf('function pilot('))
    .replace(/    const asset = [\s\S]*?    if \(CSS.supports/,'    if (CSS.supports')
    .replace('measure(reuse, update)','measure(reuse, update, host)')
    .replace('const content = createBlockContent();','let calls=0;const content = (host?trial:baseline)((...args)=>{calls++;return window.morphdom(...args)});')
    .replace('app.messageFormatting(s,\'Demo\',false,false,undefined)',"DOMPurify.sanitize(converter.makeHtml(s.replace(/“[^”]*”/g,x=>'<q>'+x+'</q>')))")
    .replace('const stats={reuse','const stats={host,reuse')
    .replace('return stats;', "stats.calls=calls;row.remove();editor.value='';return stats;");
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
function trial(morphdom){${host(source.replace(part('+'),part('-')))}}
${measure}
(async()=>{
    const update=updater(), output=[];
    for(const n of [0,1,3,2,2,3,1,0]){
        await new Promise(r=>setTimeout(r,350));
        output.push(await measure(!!(n&1),update,!!(n&2)));
    }
    done(output);
})().catch(e=>done({error:String(e)+' at '+e.line}));`);
