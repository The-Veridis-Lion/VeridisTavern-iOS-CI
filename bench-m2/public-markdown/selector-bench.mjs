// Compare just the document input queue on the actual empty iOS installation.
// No dispatch or change to the app's jQuery, plugin registry or configuration.
export async function selectorBench(reverse, supplied) {
    const host=window.jQuery, editor=document.getElementById('send_textarea');
    const delegates=host._data(document,'events').input;
    const count=delegates.delegateCount;
    if(!editor || host.fn.jquery!=='3.5.1' || count!==124)throw Error('different fixture: '+count);
    const stock=supplied || await (await fetch(new URL('/lib/jquery-3.5.1.min.js',location.href))).text();
    const assert=(ok)=>{if(!ok) throw Error('selector contract')};
    assert(stock.includes('function ue(){var r=[];return function e('));
    const original = 'function ue(){var r=[];return function e(t,n){return r.push(t+" ")>b.cacheLength&&delete e[r.shift()],e[t+" "]=n}}';
    const queue = 'function vtFifo(){var keys=[],head=0;return function put(key,value){if(keys.push(key+" ")-head>b.cacheLength){delete put[keys[head]];keys[head++]=null;if(head===128){keys=keys.slice(head);head=0}}return put[key+" "]=value}}';
    const gate='n.__TAURITAVERN_HOST__?.platform==="ios"&&!n.CSS.supports("content-visibility","auto")';
    function installQueue(source) {
        function edit(from,to){
            if(source.split(from).length!==2)throw Error('Unrecognized jQuery 3.5.1');
            source=source.replace(from,()=>to);
        }
        edit(original,queue+original);
        edit('m=ue(),x=ue(),A=ue(),N=ue()', 'm=ue(),vtOld='+gate+',x=vtOld?vtFifo():ue(),A=vtOld?vtFifo():ue(),N=ue()');
        return source;
    }
    const ios = 'n.__TAURITAVERN_HOST__?.platform==="ios"&&!n.CSS.supports("content-visibility","auto")';

    function transform(src, mode = 'both', gate = ios) {
        if (mode === 'stock') return src;
        assert(['id', 'trim', 'both'].includes(mode));
        function change(before, after) {
            assert(src.split(before).length===2);
            src = src.replace(before, () => after);
        }
        change('var d=function(n){var e,d,b,', 'var d=function(n){var vtSimpleId=' + gate + ',e,d,b,');
        // Seeded selectors start with '#' and end in a single unescaped space.
        // The original global trim pattern has exactly one match. Still execute
        // it on the original text for legacy captures, then restore lastIndex.
        if (mode !== 'id') {
            const trim = 't.replace($,"$1")';
            const condition = 'vtSimpleId&&r&&t[0]==="#"&&t.charCodeAt(t.length-1)===32&&t.charCodeAt(t.length-2)>32&&t.indexOf("\\\\")<0';
            change('return g(' + trim + ',e,n,r)',
                'return g(' + condition + '&&$.test(t)?($.lastIndex=0,t.slice(0,-1)):' + trim + ',e,n,r)');
        }
        // A custom prefilter may supply a non-string; keep its coercion as-is.
        // The stock CSS unescape expression cannot match without a backslash.
        if (mode !== 'trim') {
            change('b.filter.ID=function(e){var t=e.replace(te,ne);',
                'b.filter.ID=function(e){var t=vtSimpleId&&typeof e==="string"&&e.indexOf("\\\\")<0?e:e.replace(te,ne);');
        }
        return src;
    }
    const oldMatcher='function(e,t,n){var r=!o&&(n||t!==w)||((i=t).nodeType?u(e,t,n):l(e,t,n));return i=null,r}';
    const pair='u=be(function(e){return e===i},a,!0),l=be(function(e){return-1<P(i,e)},a,!0),c=['+oldMatcher+']';
    // The two snapshots must be separate. A plugin can replace $.expr.relative,
    // trigger reentrant compilation, or change its own return values on each read.
    const snapshots='var i,D=a.dir,N=a.next,B=r++,F=a.first,d=a.dir,z=a.next,b=r++,h=a.first';
    const lazy='function vtContext(o,a){'+snapshots+',u,l;return function(e,t,n){'+
        'var r=!o&&(n||t!==w)||((i=t).nodeType?'+
        '(u||(u=vtBind(function(e){return e===i},D,N,!0,B,F)))(e,t,n):'+
        '(l||(l=vtBind(function(e){return-1<P(i,e)},d,z,!0,b,h)))(e,t,n));return i=null,r}}';
    const single='function vtContext(o,a){'+snapshots+';return function(e,t,n){'+
        'var y=!o&&(n||t!==w);if(!y){var one=(i=t).nodeType,u=one?D:d,l=one?N:z,p=one?B:b,c=l||u,f="parentNode"===c;'+
        'y=!1;if(one?F:h){while(e=e[u])if(1===e.nodeType||f){y=one?e===i:-1<P(i,e);break}}'+
        'else{var r,j,q,a=[k,p];if(n){while(e=e[u])if((1===e.nodeType||f)&&(one?e===i:-1<P(i,e))){y=!0;break}}'+
        'else while(e=e[u])if(1===e.nodeType||f)if(j=(q=e[S]||(e[S]={}))[e.uniqueID]||(q[e.uniqueID]={}),l&&l===e.nodeName.toLowerCase())e=e[u]||e;'+
        'else{if((r=j[c])&&r[0]===k&&r[1]===p){y=a[2]=r[2];break}if((j[c]=a)[2]=one?e===i:-1<P(i,e)){y=!0;break}}}}'+
        'return i=null,y}}';
    function traversal(src, mode='lazy', enabled=gate) {
        if(mode==='stock') return src;
        assert(['lazy','single'].includes(mode));
        const edit=(a,b)=>{assert(src.split(a).length===2);src=src.replace(a,()=>b);};
        // Preserve the original matcher and traversal creation when the gate is off.
        edit('function Ee(e){','var vtUseTraversal='+enabled+';'+(mode==='lazy'?lazy:single)+'function Ee(e){');
        edit(pair,'u,l,c=vtUseTraversal?[vtContext(o,a)]:('+pair.slice(0,pair.indexOf('c=['))+'['+oldMatcher+'])');
        if (mode==='lazy') {
            edit('function be(s,e,t){var u=e.dir,l=e.next,c=l||u,f=t&&"parentNode"===c,p=r++;return e.first?',
                'function be(s,e,t){var u=e.dir,l=e.next;return vtBind(s,u,l,t,r++,e.first)}'+
                'function vtBind(s,u,l,t,p,first){var c=l||u,f=t&&"parentNode"===c;return first?');
        }
        return src;
    }
    const scripts=[stock,installQueue(stock),transform(stock),traversal(stock),traversal(transform(installQueue(stock)))];
    const caches=scripts.map((src,i)=>{
        const module={exports:{}};
        const load=new Function('module','exports','define',src+'\n//# sourceURL=selector-trial-'+i+'.js');
        load.call(window,module,module.exports,undefined);
        const jq=module.exports;
        assert(jq.fn.jquery==='3.5.1' && jq.expr.cacheLength===50 && window.jQuery===host && jq!==host);
        return jq;
    });
    const event=host.Event('input',{target:editor});
    // All copies operate on the same DOM path, event object and unmodified delegate descriptors.
    const runHandlers=(jq,e=event)=>jq.event.handlers.call(document,e,delegates);
    function check(target) {
        const e=host.Event('input',{target});
        const expected=runHandlers(host,e);
        for(const jq of caches) {
            const current=runHandlers(jq,e);
            assert(current.length===expected.length);
            current.forEach((row,i)=>{
                assert(row.elem===expected[i].elem && row.handlers.length===expected[i].handlers.length);
                row.handlers.forEach((h,j)=>assert(h===expected[i].handlers[j]));
            });
        }
        return expected.some(x=>x.elem!==document);
    }
    let positive=0;
    check(editor);
    for (const rec of delegates.slice(0,count)) {
        const target=document.querySelector(rec.selector);
        if(target && check(target))positive++;
    }
    assert(positive>0);
    const width=runHandlers(host).length;
    const pause=ms=>new Promise(ok=>setTimeout(ok,ms));
    const rows=[];
    let checked=0;
    for (let block=-1;block<10;block++) {
        const order=Array.from(caches,(_,i)=>(i+5+block)%5);
        if((block>=5)!==reverse)order.reverse();
        for(const mode of order) {
            const times=[],jq=caches[mode];
            await pause(40);
            for(let k=0;k<(block<0?12:36);k++) {
                const start=performance.now(), got=runHandlers(jq), end=performance.now();
                assert(got.length===width);
                times.push(end-start);
                if((k+1)%6===0)await pause(10);
            }
            if(block>=0)rows.push({block,mode,times,positive,count,width});
        }
        assert(host._data(document,'events').input===delegates && delegates.delegateCount===count);
        assert(!check(editor));
        checked++;
    }
    assert(checked===11 && rows.length===50);
    return rows;
}
