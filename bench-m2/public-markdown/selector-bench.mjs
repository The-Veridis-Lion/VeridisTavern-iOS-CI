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
function solo(src, multi=false) {
    const edit=(a,b)=>{assert(src.split(a).length===2);src=src.replace(a,()=>b);};
    // When the first filter fails, the two ancestor matchers will not run.
    // Snapshot their mutable settings/counters in original order regardless.
    edit('function be(s,e,t){var u=e.dir,l=e.next,c=l||u,f=t&&"parentNode"===c,p=r++;return e.first?',
        'function be(s,e,t){var u=e.dir,l=e.next;return vtBind(s,u,l,t,r++,e.first)}'+
        'function vtBind(s,u,l,t,p,first){var c=l||u,f=t&&"parentNode"===c;return first?');
    edit('b.filter.ID=function(e){var t=e.replace(te,ne);','vtId=b.filter.ID=function(e){var t=e.replace(te,ne);');
    const compile=src.slice(src.indexOf('f=se.compile=function'),src.indexOf(',g=se.select=function'));
    const finalize=compile.slice(compile.indexOf('(a=A(e,'),compile.indexOf('}return a}'));
    const setup='function Ee(e){for(var i,t,n,r=e.length,o=b.relative[e[0].type],a=o||b.relative[" "],s=o?1:0,';
    const helper=`
    var vtId,vtApply=Function.prototype.apply,vtCall=Reflect.apply;
    function vtGroup(e,i,o){var a,v,y,m,x,r;${finalize};return a}
    function vtStd(isGroup,e,t){return isGroup?t:t[S]?vtGroup(e,[t],[]):vtGroup(e,[],[t])}
    function vtContext(D,N,B,F,d,z,j,h){
      var i,u=vtBind(function(e){return e===i},D,N,!0,B,F),l=vtBind(function(e){return -1<P(i,e)},d,z,!0,j,h);
      return [function(e,t,n){var r=(n||t!==w)||((i=t).nodeType?u(e,t,n):l(e,t,n));return i=null,r}][0]
    }
    function vtSingle(name,e,many){
      var size=e.length,o=b.relative[e[0].type],a=o||b.relative[" "];
      if(size!==1||o)return vtStd(many,name,vtMany(e,size,o,a));
      var D=a.dir,N=a.next,B=r++,F=a.first,d=a.dir,z=a.next,j=r++,H=a.first,ctx;
      var t=b.relative[e[0].type];
      if(t)return vtStd(many,name,be(vtContext(D,N,B,F,d,z,j,H),t));
      var fn=b.filter[e[0].type],ap=fn.apply,isID=fn===vtId&&ap===vtApply,args=e[0].matches;
      var test=isID?vtCall(fn,null,args==null?[]:args):vtCall(ap,fn,[null,args]);
      if(test[S])return vtStd(many,name,Ce(false,false,test,false,false,false));
      if(!isID)return vtStd(many,name,we([vtContext(D,N,B,F,d,z,j,H),test]));
      ${multi?'if(many)return function(e,t,n){return !!(test(e,t,n)&&(ctx?ctx(e,t,n):n||t!==w||(ctx=vtContext(D,N,B,F,d,z,j,H))(e,t,n)))};':''}
      var f=function r(e,t,n,r,i){
        var o,l="0",c=e&&[],p=w,dst=e||b.find.TAG("*",i),q=k+=null==p?1:Math.random()||.1,g=dst.length;
        for(i&&(w=t==C||t||i);l!==g&&null!=(o=dst[l]);l++)if(o){
          t||o.ownerDocument==C||(T(o),n=!E);
          var root=t||C;
          if(test(o,root,n)&&(ctx?ctx(o,root,n):n||root!==w||(ctx=vtContext(D,N,B,F,d,z,j,H))(o,root,n)))r.push(o);
          i&&(k=q)
        }
        return i&&(k=q,w=p),c
      };
      A(name,f).selector=name;
      return f
    }
    function Ee(e){${multi?'return vtSingle(null,e,true)':'var r=e.length,o=b.relative[e[0].type],a=o||b.relative[" "];return vtMany(e,r,o,a)'}}
    function vtMany(e,r,o,a){for(var i,t,n,s=o?1:0,`;
    edit(setup,helper);
    edit(compile,`f=se.compile=function(e,t){
      var a=A[e+" "];if(a)return a;
      t||(t=h(e));var n=t.length;if(n===1)return vtSingle(e,t[0]);
      var i=[],o=[];while(n--)(a=Ee(t[n]))[S]?i.push(a):o.push(a);
      return vtGroup(e,i,o)
    }`);
    return src;
}
    const scripts=[stock,solo(stock,true)];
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
    for (let block=-1;block<24;block++) {
        const order=Array.from(caches,(_,i)=>(i+2+block)%2);
        if((block>=12)!==reverse)order.reverse();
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
    assert(checked===25 && rows.length===48);
    return rows;
}
