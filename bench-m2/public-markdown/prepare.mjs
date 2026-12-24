// Measure the actual painted characters on a generated page, with the same 24 outputs as the drag test.
import fs from 'node:fs';
import {composerIds} from './composer-ids.mjs';
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import {markers,guardSource} from './plain.mjs';
const [out,input]=process.argv.slice(2);
const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r','');
const source=read(input);
const jquery=read(input.replace('scripts/tauri/message/block-content.js','lib/jquery-3.5.1.min.js'));
fs.writeFileSync(out+'/jquery.js',composerIds(jquery,true));
const lib=createRequire(import.meta.url)(resolve(out,'showdown.js'));
const guarded=Object.keys(markers).map(k=>{
    const src=guardSource(lib.subParser(k).toString(),'', [k]);
    return "['"+k+"',showdown.subParser('"+k+"'),"+src+"]";
}).join(',\n');
const span=guardSource(lib.subParser('hashHTMLSpans').toString(),'', ['hashHTMLSpans']);
const start=span.indexOf('  // Hash tags with properties'),end=span.indexOf('  /*showdown.helper.matchRecursiveRegExp',start);
if(start<0 || end<start)throw Error('span body');
const tail=span.slice(0,start)+'  if (typeof text !== "string" || text.indexOf("<") !== -1) {\n'+span.slice(start,end)+'  }\n'+span.slice(end);
const chats=read(input.replace('tauri/message/block-content.js','chats.js'));
function declaration(name){
    const pos=chats.indexOf('export function '+name+'(');
    if(pos<0)throw Error('hook source');
    return chats.slice(pos+7,chats.indexOf('\n}',pos)+2);
}
const hooks=declaration('addDOMPurifyHooks');
const lookup='        const isMediaAllowed = isExternalMediaAllowed();\n        if (isMediaAllowed) {\n            return;\n        }\n\n';
const tag="            case 'IMG': {";
if(!hooks.includes(lookup)||!hooks.includes(tag))throw Error('media hook');
const media=hooks.replace(lookup,'').replace(tag,tag+'\n                if (isExternalMediaAllowed()) return;');
const setup=body=>`(()=>{
    const DOMPurify=window.DOMPurify();
    const selected_group=null,characters=[{avatar:'Demo'}],this_chid=0;
    const power_user={forbid_external_media:false,external_media_allowed_overrides:[],external_media_forbidden_overrides:[]};
    ${declaration('getCurrentEntityId')}
    ${declaration('isExternalMediaAllowed')}
    ${body}
    addDOMPurifyHooks();
    return DOMPurify;
})()`;
const utils=read(input.replace('tauri/message/block-content.js','utils.js'));
const watch=utils.slice(utils.indexOf('export class Stopwatch {'),utils.indexOf('\n}',utils.indexOf('export class Stopwatch {'))+2).replace('export class','class');
if(!watch.includes('await action()'))throw Error('Stopwatch');
const policy=read(input.replace('message/block-content.js','perf/streaming-render-policy.js')).replaceAll('export function','function');
const formatter=read(input.replace('tauri/message/block-content.js','util/showdown-patch.js'));
const register=read(new URL('./parser.js',import.meta.url));
const host=src=>src.slice(src.indexOf('const MORPH_OPTIONS')).replace('export function','function')+'\n return createBlockContent();';
const test=read(new URL('./benchmark.mjs',import.meta.url));
const measure=test.slice(test.indexOf('async function measure'),test.indexOf('function pilot('))
    .replace(/    const asset = [\s\S]*?    if \(CSS.supports/,'    if (CSS.supports')
    .replace('const content = createBlockContent();','const content = baseline(window.morphdom);')
    .replace('    const fmt = s => app.messageFormatting(s,\'Demo\',false,false,undefined);', `    const app={converter};
    const fmt=s=>DOMPurify.sanitize(app.converter.makeHtml(s.replace(/“[^”]*”/g,x=>'<q>'+x+'</q>')), {MESSAGE_SANITIZE:true,ADD_TAGS:['custom-style']});`);
fs.writeFileSync(out+'/index.html',`<!doctype html><meta charset=utf-8><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<style>
body{margin:0;color:#242424;font:17px/1.6 -apple-system,sans-serif}
#chat{height:640px;overflow:auto;padding:12px;background:#f9f9f9}
#chat .mes .mes_text p{margin:0 0 .5em}
#chat .mes[is_user="false"] .mes_block .mes_text q{color:#375945;border-radius:6px;border:1px solid #e1dbda;box-shadow:0 1px 2px #0002}
textarea{position:fixed;left:26px;top:686px;display:block;margin:0;padding:0;width:300px;height:40px;
-webkit-appearance:none;border:none;background:white;color:black;resize:none;font:24px/36px -apple-system,sans-serif;
letter-spacing:0;text-align:left;white-space:pre;overflow:hidden}
#send_textarea.tt-ios-stream-editor,.mes_text.tt-ios-stream-body{will-change:auto}
body.hints #send_textarea.tt-ios-stream-editor, body.hints .mes_text.tt-ios-stream-body{will-change:opacity}
</style>
<section id="chat"></section><section><section><section><section><textarea id="send_textarea"></textarea></section></section></section></section>
<script>window.done=v=>window.webkit.messageHandlers.done.postMessage(JSON.stringify(v));window.onerror=e=>done({error:String(e)})</script>
<script src="jquery.js"></script><script src="morphdom.js"></script><script src="showdown.js"></script><script src="purify.js"></script><script src="script.js"></script>`);
fs.writeFileSync(out+'/script.js',`
window.__TAURITAVERN_HOST__={platform:'ios'};
const converter=new showdown.Converter({simpleLineBreaks:true,tables:true,emoji:true,literalMidWordUnderscores:true,parseImgDimensions:true,underline:true,strikethrough:true,disableForced4SpacesIndentedSublists:true});
const gates=[${guarded}];
const normalClean=${setup(hooks)}, mediaClean=${setup(media)};
const shorterTail=${tail};
const select=which=>{
    window.DOMPurify=which && window.__case===7 ? mediaClean : normalClean;
    for(const [k,orig,fast] of gates)showdown.subParser(k,which?fast:orig);
    if(which&&window.__case===6)showdown.subParser('hashHTMLSpans',shorterTail);
};
${watch}
${policy}
function baseline(morphdom){${host(source)}}
${formatter.replace('export function','function')}
addShowdownPatch(window.showdown);
${register}
${measure}
(async()=>{
    const update=updater(), output=[];
    const doc=jQuery(document);
    let hits=0;
    // Generated settings controls plus matching delegates and direct listeners.
    for(let i=0;i<130;i++)doc.on('input','#setting_'+i,()=>{throw Error('unrelated control')});
    doc.on('input','#send_textarea',()=>hits++);
    doc.on('input','textarea',()=>hits++);
    doc.on('input',()=>hits++);
    // Exercise both paths before measuring either. All prose is generated here.
    for(const fast of [false,true]) {
        window.__case=fast?2:0;window.__guarded=fast;
        select(fast);
        const warm=await measure(fast,update,register);
        if(warm.match!==156 || warm.same!==14)throw Error('warmup');
    }
    window.webkit.messageHandlers.done.postMessage('warm');
    window.__measureInk=true;
    for(const n of [2,0,9,9,0,2,0,9,2,2,9,0]){
        document.body.classList.add('hints');
        hits=0;window.__quickTokens=false;window.__checkIds=n===9;
        window.__case=n;window.__guarded=n>=2;
        select(window.__guarded);
        await new Promise(r=>setTimeout(r,400));
        const b=await measure(Boolean(n),update,register);
        if(!b.verifiedStyle)throw Error('style mismatch');
        if(hits!==66||(window.__quickTokens>0)!==window.__checkIds)throw Error('delegation '+hits);
        output.push({...b,hits,tokenized:Boolean(window.__quickTokens),variant:n,pass:output.length});
    }
    done(output);
})().catch(e=>done({error:String(e)+' at '+e.line}));`);
