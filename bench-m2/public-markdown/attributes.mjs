// Generated detached dialogue only. Time the cost of enumerating attributes
// at two sizes. Neither the app nor the document's prototypes are modified.
export async function attrBench(reverse) {
    const check = v => { if (!v) throw Error('DOM fixture'); };
    function baseline(a,b) {
        if (a.nodeType!==1 || b.nodeType!==1 || a.localName!==b.localName ||
            a.namespaceURI!==b.namespaceURI || a.attributes.length!==b.attributes.length) return false;
        for (const entry of a.attributes) {
            if (entry.value!==b.getAttribute(entry.name)) return false;
        }
        return true;
    }
    function empty(a,b) {
        if (a.nodeType!==1 || b.nodeType!==1 || a.localName!==b.localName ||
            a.namespaceURI!==b.namespaceURI) return false;
        const n=a.attributes.length;
        if (n!==b.attributes.length) return false;
        if (!n) return true;
        for (const entry of a.attributes) {
            if (entry.value!==b.getAttribute(entry.name)) return false;
        }
        return true;
    }
    function data(count,full) {
        const a=document.createElement('section'), b=a.cloneNode(false);
        const markup=i=>Array.from({length:count},(_,j)=>
            '<p'+(full || j%20===0?' data-k="'+(j%40===0?i:j)+'"':'')+'>'+
            '港口的汽笛响了，'+'<q'+(full||j%20===0?' class="line"':'')+'>列车到站了。</q></p>'
        ).join('');
        const first=markup(1), second=markup(2);
        a.innerHTML=first;
        b.innerHTML=second;
        return {a,b,first,second,expected:2*count-Math.ceil(count/40)};
    }
    function walk(pair,test,parse) {
        const {a,b,first,second}=pair;
        if(parse){a.innerHTML=first;b.innerHTML=second;}
        let total=0;
        for(let x=a.firstChild,y=b.firstChild;x&&y;x=x.nextSibling,y=y.nextSibling) {
            total+=test(x,y) && !x.matches('[contenteditable],.panel,.holder,.shadow,.floating');
            total+=test(x.lastChild,y.lastChild) && !x.lastChild.matches('[contenteditable],.panel,.holder,.shadow,.floating');
        }
        return total;
    }
    const rows=[];
    const next=()=>new Promise(ok=>requestAnimationFrame(()=>ok()));
    for(const [count,full,parse,iterations] of [[192,0,0,32],[288,0,0,32],[192,1,0,24],[192,0,1,12]]) {
        const A=data(count,full), B=data(count,full);
        for(let t=-4;t<24;t++) {
            const second=Number(([0,1,1,0][(t+4)%4]^Number(reverse)));
            const swap=(t+4)%2;
            const row=[count,full,parse,t,second,iterations];
            for(const id of [second,1-second]) {
                const fn=id ? empty : baseline, fixture=swap^id ? B : A;
                await next();
                let hits=0;
                const start=performance.now();
                for(let j=0;j<iterations;j++)hits+=walk(fixture,fn,parse);
                const elapsed=performance.now()-start;
                check(hits===fixture.expected*iterations);
                row[6+id]=Math.round(elapsed*1000);
            }
            if(t>=0)rows.push(row);
        }
    }
    return rows;
}
