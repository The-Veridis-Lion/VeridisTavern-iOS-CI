// Transform the pinned Sizzle cache factory. The other two caches, all
// selectors, capacity, dispatch and all matcher calls remain stock.
export const original = 'function ue(){var r=[];return function e(t,n){return r.push(t+" ")>b.cacheLength&&delete e[r.shift()],e[t+" "]=n}}';
export const queue = 'function vtFifo(){var keys=[],head=0;return function put(key,value){if(keys.push(key+" ")-head>b.cacheLength){delete put[keys[head]];keys[head++]=null;if(head===128){keys=keys.slice(head);head=0}}return put[key+" "]=value}}';
export const gate='n.__TAURITAVERN_HOST__?.platform==="ios"&&!n.CSS.supports("content-visibility","auto")';
export function installQueue(source,diagnostic=false) {
    function edit(from,to){
        if(source.split(from).length!==2)throw Error('Unrecognized jQuery 3.5.1');
        source=source.replace(from,()=>to);
    }
    edit(original,queue+original);
    edit('m=ue(),x=ue(),A=ue(),N=ue()', 'm=ue(),vtOld='+gate+',x=vtOld?vtFifo():ue(),A=vtOld?vtFifo():ue(),N=ue()');
    if(diagnostic){
        // Cold FIFOs on both sides, before all warm-up iterations.
        edit('T(),d.sortDetached=', 'T(),n.__vtCompareCaches=function(use){if(!vtOld)throw Error("Expected old WebKit");x=use?vtFifo():ue();A=use?vtFifo():ue();return [x.name,A.name]},d.sortDetached=');
    }
    return source;
}

import { readFileSync, writeFileSync } from 'node:fs';
const file=process.argv[2];
const source=readFileSync(file,'utf8');
writeFileSync(file,installQueue(source,true));
