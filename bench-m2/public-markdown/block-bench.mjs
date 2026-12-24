// Compare the bundled parser with three identically injected parsers. Only
// numeric measurements of generated dialogue leave the blank simulator.
export async function blockBench(reverse, factories, format=null) {
    const sd=globalThis.showdown,key='hashHTMLBlocks',installed=sd.subParser(key);
    if(!format) {
        const app=await import(new URL('/script.js',location.href).href);
        format=s=>app.messageFormatting(s,'Demo',false,false,undefined);
    }
    const parsers=[installed,...factories.map(f=>f(sd))];
    const check=ok=>{if(!ok)throw Error('block agreement');};
    const gap=ms=>new Promise(ok=>setTimeout(ok,ms));
    const rows=[];
    for(const kind of (reverse?[2,1,0]:[0,1,2])) {
        const state={converter:{_dispatch:(_n,t)=>t},gHtmlBlocks:[]};
        const lines=Array.from({length:240},(_,i)=>'第'+(i+1)+'站，海边的列车从灯塔前经过。'+
            (i%3===1?'青色':'蓝色')+'车厢映着清晨的微光。“下一站就是港口了。”旅客收起地图，窗外是一望无际的海岸线。');
        if(kind===1)for(let i=0;i<lines.length;i+=19)
            lines[i]='<span class="station">Stop</span> <small>07:20</small> '+lines[i];
        if(kind===2)for(let i=0;i<lines.length;i+=8)
            lines[i]='<span>Train</span><br><time>07:20</time> <em>Waiting</em> <a href="#platform">Map</a>\n'+lines[i];
        const raw=lines.join('\n\n'),alt=raw.replaceAll('青色','绿色');
        const samples=[];
        const hook=(s,o,g)=>{
            samples.push([s,Boolean(o.backslashEscapesHTMLTags)]);
            return installed(s,o,g);
        };
        sd.subParser(key,hook);
        try{
            for(let i=39;i<78;i++){
                const n=6320+i*80;
                format(raw.slice(0,n));format(alt.slice(0,n));
                if(i%4===0)await gap(10);
            }
        }finally{sd.subParser(key,installed);}
        check(samples.length>=78);
        const options=[{}, {backslashEscapesHTMLTags:true}];
        function pass(fn,collect){
            let size=0;
            const out=collect?[]:null;
            for(let i=0;i<samples.length;i++){
                const row=samples[i], s=fn(row[0],options[+row[1]],state);
                size+=s.length;
                // The synthetic strings contain no complete block openers.
                if(collect){check(state.gHtmlBlocks.length===0);out.push(s);}
            }
            return collect ? out : size;
        }
        const searches=[];
        const original=String.prototype.search;
        let expected;
        for(const fn of parsers){
            let count=0;
            try{
                String.prototype.search=function(rx){
                    if(rx instanceof RegExp && rx.source.startsWith('^ {0,3}(<'))count++;
                    return original.apply(this,arguments);
                };
                const actual=pass(fn,true);
                if(!expected)expected=actual;
                else check(actual.every((t,j)=>t===expected[j]));
                searches.push(count);
            } finally {String.prototype.search=original;}
        }
        check(searches[0]===searches[1] && searches[2]===searches[3]);
        const size=expected.reduce((n,s)=>n+s.length,0);
        for(let round=-2;round<12;round++){
            const order=parsers.map((_,i)=>(i+round+4)%4);
            if((round%8>=4)!==reverse)order.reverse();
            for(const mode of order){
                await gap(25);
                const times=[];
                for(let rep=0;rep<3;rep++) {
                    const t=performance.now(),n=pass(parsers[mode]),end=performance.now();
                    check(n===size);times.push(end-t);
                }
                if(round>=0) rows.push({kind,round,mode,times,count:samples.length,searches});
            }
        }
    }
    return rows;
}
