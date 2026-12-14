const CFG = {
  lotofacil:{nome:'Lotofácil',min:1,max:25,n:15,kmax:18,par:[6,9]},
  megasena:{nome:'Mega-Sena',min:1,max:60,n:6,kmax:10,par:[2,4]},
  lotomania:{nome:'Lotomania',min:0,max:99,n:20,k0:50,kmax:50,par:[20,30]},
  duplasena:{nome:'Dupla Sena',min:1,max:50,n:6,kmax:10,par:[2,4]},
  quina:{nome:'Quina',min:1,max:80,n:5,kmax:15,par:[1,4]},
  loteca:{nome:'Loteca',col:14,ops:['1','X','2']},
  timemania:{nome:'Timemania',min:1,max:80,n:7,k0:10,kmax:10,par:[3,7]},
  supersete:{nome:'Super Sete',col:7,ops:'0123456789'.split('')},
  diadesorte:{nome:'Dia de Sorte',min:1,max:31,n:7,kmax:15,par:[2,5]}
};
Object.keys(CFG).forEach(k=>CFG[k].urls=['https://loteriascaixa-api.herokuapp.com/api/'+k,'https://loteriascaixa-api.herokuapp.com/api/'+k+'/','https://servicebus2.caixa.gov.br/portaldeloterias/api/'+k]);
const MES=['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
let jogo='lotofacil', dados={}, ultimosJogos=[];
const $=id=>document.getElementById(id);
const pad=n=>Array.isArray(n)?n.join('/'):typeof n==='string'?n:String(n).padStart(2,'0');

function aba(j){
  jogo=j;
  document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('on',b.id==='t-'+j));
  $('meuJogo').placeholder=CFG[j].col?(j==='loteca'?'ex.: 1 X 2 1 1 X 2 ... (14 jogos)':'ex.: 3 0 7 4 2 1 9'):'ex.: 01 03 04 07 ...';
  $('saida').innerHTML='';['relProg','relModelos','relFech'].forEach(i=>$(i).innerHTML='');$('saidaConf').innerHTML='';$('acoesSaida').classList.add('hidden');
  montarFiltros();
  if(dados[j]){status('Dados carregados: '+dados[j].length+' concursos.','ok');mostrarDados()}else{esconderPaineis();carregar(false)}
}

function status(txt,cls){const s=$('status');s.textContent=txt;s.className='status '+(cls||'')}
function esconderPaineis(){['cardStats','cardGerar'].forEach(i=>$(i).classList.add('hidden'))}

// ---------- dados ----------
function colRes(c,j,s){
  const C=CFG[j];
  if(j==='supersete'){const d=(s||[]).map(x=>String(parseInt(x,10)));return d.length===7&&!d.includes('NaN')?d:null}
  let d=(s||[]).map(x=>String(x).toUpperCase().trim());
  if(d.length===14&&d.every(x=>C.ops.includes(x)))return d;
  d=(c.listaResultadoEquipeEsportiva||c.jogos||[]).map(o=>{const g=Object.keys(o).filter(k=>/gol/i.test(k)).map(k=>+o[k]).filter(x=>!isNaN(x));return g.length>=2?(g[0]>g[1]?'1':g[0]<g[1]?'2':'X'):null});
  return d.length===14&&!d.includes(null)?d:null;
}
function normalizar(lista,j){
  const C=CFG[j],out=[];
  for(const c of lista){
    const num=c.concurso??c.numero;if(num==null)continue;
    const data=c.data||c.dataApuracao||'',sets=[c.dezenas||c.listaDezenas];
    if(j==='duplasena')sets.push(c.dezenasSegundoSorteio||c.listaDezenasSegundoSorteio);
    for(const s of sets){
      if(C.col){const d=colRes(c,j,s);if(d)out.push({num:+num,data,d});continue}
      const d=(s||[]).map(x=>parseInt(x,10)).filter(x=>!isNaN(x)).sort((a,b)=>a-b);
      if(d.length===C.n)out.push({num:+num,data,d});
    }
  }
  return out.sort((a,b)=>a.num-b.num);
}
async function buscar(url,ms=35000){
  const ctl=new AbortController(),t=setTimeout(()=>ctl.abort(),ms);
  try{const r=await fetch(url,{signal:ctl.signal});if(!r.ok)throw new Error('HTTP '+r.status);return await r.json()}
  finally{clearTimeout(t)}
}
async function carregar(forcar){
  const j=jogo,btn=$('btnCarregar');
  if(!forcar){
    try{const c=JSON.parse(localStorage.getItem('lot_'+j)||'null');
      if(c&&Date.now()-c.t<6*3600e3){dados[j]=c.lista;status('Dados do cache local ('+c.lista.length+' concursos). Clique para atualizar.','ok');mostrarDados();return}}catch(e){}
    status('Nenhum dado carregado. Clique em "Baixar todos os concursos".');return;
  }
  btn.disabled=true;status('Baixando o histórico completo; comparando as fontes…','load');

  // Consulta todas as fontes: a API oficial da CAIXA costuma devolver apenas
  // o concurso mais recente, enquanto a fonte histórica pode devolver a série inteira.
  const tentativas=CFG[j].urls.map(async u=>{
    const r=await buscar(u);
    const arr=normalizar(Array.isArray(r)?r:[r],j);
    if(!arr.length)throw new Error('A fonte não retornou concursos válidos');
    return arr;
  });
  const resultados=await Promise.allSettled(tentativas);
  let lista=null,erro=[];
  resultados.forEach(r=>{
    if(r.status==='fulfilled'){
      if(!lista||r.value.length>lista.length)lista=r.value;
    }else erro.push(r.reason?.message||'falha na consulta');
  });

  // Preserva um histórico local maior caso uma fonte responda somente com o último concurso.
  try{
    const cache=JSON.parse(localStorage.getItem('lot_'+j)||'null');
    if(cache&&Array.isArray(cache.lista)&&cache.lista.length){
      const uniao=new Map();
      [...cache.lista,...(lista||[])].forEach(c=>{
        const chave=String(c.num)+'|'+String(c.data||'')+'|'+c.d.join(',');
        uniao.set(chave,c);
      });
      const mesclado=[...uniao.values()].sort((a,b)=>a.num-b.num);
      if(!lista||mesclado.length>lista.length)lista=mesclado;
    }
  }catch(e){}

  btn.disabled=false;
  if(!lista){status('Não foi possível baixar os resultados. '+(erro.join('; ')||'Verifique a conexão e tente novamente.'),'err');return}
  dados[j]=lista;
  try{localStorage.setItem('lot_'+j,JSON.stringify({t:Date.now(),lista}))}catch(e){}

  const concursosUnicos=new Set(lista.map(c=>c.num)).size;
  if(concursosUnicos<30){
    status('Atenção: foram encontrados apenas '+concursosUnicos+' concursos. Não vou tratar essa base como histórico completo. Tente novamente mais tarde ou confira sua conexão.','err');
  }else{
    status('Histórico carregado: '+concursosUnicos+' concursos ('+lista.length+' resultados/sorteios). Último: '+lista[lista.length-1].num+'.','ok');
  }
  if(jogo===j)mostrarDados();
}

// ---------- estatísticas ----------
const cacheCalc=new WeakMap();
function calc(){
  const C=CFG[jogo],L=dados[jogo];
  if(cacheCalc.has(L))return cacheCalc.get(L);
  if(C.col){const f=C.ops.map(()=>Array(C.col).fill(0));L.forEach(c=>c.d.forEach((s,i)=>f[C.ops.indexOf(s)][i]++));const r={f};cacheCalc.set(L,r);return r}
  const {max,min}=C,freq=Array(max+1).fill(0),atraso=Array(max+1).fill(0);
  L.forEach(c=>c.d.forEach(n=>freq[n]++));
  for(let n=min;n<=max;n++){let a=0;for(let i=L.length-1;i>=0&&!L[i].d.includes(n);i--)a++;atraso[n]=a}
  const r={freq,atraso};cacheCalc.set(L,r);return r;
}
function pct(arr,p){const s=[...arr].sort((a,b)=>a-b);return s[Math.min(s.length-1,Math.max(0,Math.round(p*(s.length-1))))]}
function mostrarDados(){
  ['cardStats','cardGerar','cardConf'].forEach(i=>$(i).classList.remove('hidden'));
  renderStats();
}
function renderStats(){
  const L=dados[jogo],C=CFG[jogo],{max}=C,g=$('gridStats');
  const res=()=>{const u=L[L.length-1];$('resumo').textContent='Base: '+L.length+' concursos. Último: '+u.num+(u.data?' ('+u.data+')':'')+' → '+u.d.map(pad).join(' ')};
  $('modoStats').parentNode.classList.toggle('hidden',!!C.col);
  if(C.col){
    const {f}=calc();g.className='grid';g.style.gridTemplateColumns='repeat('+(C.col+1)+',1fr)';
    let h='<div class="cell"><b>'+(jogo==='loteca'?'Jogo':'Col.')+'</b></div>';
    for(let i=1;i<=C.col;i++)h+='<div class="cell"><b>'+i+'</b></div>';
    C.ops.forEach((o,r)=>{h+='<div class="cell"><b>'+o+'</b></div>';f[r].forEach(v=>{const p=v/L.length;h+='<div class="cell" style="background:rgba(16,185,129,'+(0.1+p*(C.ops.length>3?2.5:1)).toFixed(2)+')"><span style="color:#f1f5f9">'+Math.round(100*p)+'%</span></div>'})});
    g.innerHTML=h;res();return;
  }
  const {freq,atraso}=calc(),modo=$('modoStats').value;
  g.style.gridTemplateColumns='';g.className='grid'+(max>25?' ms':'')+(max>80?' cem':'');g.innerHTML='';
  const vals=modo==='freq'?freq:atraso,mx=Math.max(...vals.slice(1))||1;
  for(let n=C.min;n<=max;n++){
    const v=vals[n],a=0.12+0.6*(v/mx),d=document.createElement('div');
    d.className='cell';d.style.background='rgba(16,185,129,'+a.toFixed(2)+')';
    d.innerHTML='<b>'+pad(n)+'</b><span>'+(modo==='freq'?(100*freq[n]/L.length).toFixed(1)+'%':v)+'</span>';
    g.appendChild(d);
  }
  res();
}

// ---------- filtros e geração ----------
function comb(a,b){let r=1;for(let i=1;i<=b;i++)r=r*(a-b+i)/i;return Math.round(r)}
function infoOdds(){
  const C=CFG[jogo],k=parseInt($('kk').value)||0,o=$('odds');
  if(C.col){const m=2**k;o.textContent='Cada jogo equivale a '+m+' aposta(s) simples. Chance do prêmio máximo por jogo: 1 em '+Math.round(C.ops.length**C.col/m).toLocaleString('pt-BR')+'.';return}
  const {max,min,n}=C,N=max-min+1,ap=C.k0?1:comb(k,n);
  o.textContent=(C.k0?'Aposta fixa de '+k+' números. ':'Cada jogo equivale a '+ap+' aposta(s) simples. ')+'Chance do prêmio máximo por jogo: 1 em '+Math.round(comb(N,n)/comb(k,n)).toLocaleString('pt-BR')+'.'+(jogo==='duplasena'?' São 2 sorteios por concurso, então sua chance por concurso é cerca de 2x essa.':'')+(C.k0?'':' Mais números por jogo = chance real maior, com custo proporcional.');
}
function montarFiltros(){
  const f=$('filtros'),kk=$('kk'),C=CFG[jogo],nn=C.n,max=C.max,k0=C.k0||nn;kk.innerHTML='';
  $('lblK').firstChild.textContent=C.col?'Colunas com 2 palpites':'Números por jogo';
  if(C.col)for(let i=0;i<=3;i++)kk.innerHTML+='<option value="'+i+'">'+(i?i+' dupla(s)':'Simples')+'</option>';
  else for(let i=k0;i<=C.kmax;i++)kk.innerHTML+='<option value="'+i+'">'+i+(i===k0?' (aposta simples)':'')+'</option>';
  infoOdds();
  const chk=(id,t,s,on)=>'<label class="chk"><input type="checkbox" id="'+id+'"'+(on?' checked':'')+'><span>'+t+'<small>'+s+'</small></span></label>';
  if(C.col){
    f.innerHTML=(jogo==='loteca'?chk('fSeq','Equilibrar empates','Entre 2 e 6 empates (X) por jogo, faixa comum no histórico.',true):chk('fSeq','Evitar jogos óbvios','Sem poucos dígitos distintos nem sequências como 0123456.',true))+chk('fPeso','Favorecer palpites mais frequentes em cada posição','Só preferência pessoal: no Super Sete não muda a probabilidade. Na Loteca o histórico tem alguma informação (mandantes vencem mais), mas não garante nada.',false);return}
  if(jogo==='lotofacil'){
    f.innerHTML=chk('fPar','Equilibrar pares e ímpares','Entre 6 e 9 pares, faixa mais comum no histórico.',true)
     +chk('fSoma','Soma das dezenas dentro da faixa típica','Usa o intervalo em que caem 90% dos concursos passados.',true)
     +chk('fRep','Repetir de 7 a 10 dezenas do último concurso','Padrão mais frequente nos resultados anteriores.',true)
     +chk('fPeso','Favorecer números mais frequentes','Só preferência pessoal: não muda a probabilidade.',false);
  }else{
    const X=!C.k0;
    f.innerHTML=chk('fPar','Equilibrar pares e ímpares','Entre '+C.par[0]+' e '+C.par[1]+' pares.',true)
     +(X?chk('fSoma','Soma das dezenas dentro da faixa típica','Usa o intervalo em que caem 90% dos concursos passados.',true)
     +chk('fSeq','Evitar mais de 2 números seguidos','Ex.: não aceita 10-11-12.',true)
     +(max>31?chk('fPop','Evitar jogos só de datas (1 a 31)','Muita gente joga aniversários. Se ganhar, você tende a dividir menos o prêmio.',true):''):'')
     +chk('fPeso','Favorecer números mais frequentes','Só preferência pessoal: não muda a probabilidade.',false);
  }
}
const on=id=>$(id)&&$(id).checked;
function sortear(min,max,n,pesos){
  const pool=Array.from({length:max-min+1},(_,i)=>i+min),w=pesos?pool.map(x=>pesos[x]+1):null,r=[];
  n=Math.min(n,pool.length);
  while(r.length<n){
    let i;
    if(w){let t=w.reduce((a,b)=>a+b,0)*Math.random();for(i=0;i<w.length;i++){t-=w[i];if(t<=0)break}if(i>=w.length)i=w.length-1}
    else i=Math.floor(Math.random()*pool.length);
    r.push(pool[i]);pool.splice(i,1);if(w)w.splice(i,1);
  }
  return r.sort((a,b)=>a-b);
}
function gerarCore(SIM){
  const {min,max,n}=CFG[jogo],L=dados[jogo],{freq}=calc();
  const k=parseInt($('kk').value)||n;
  const on=id=>!!$(id)&&$(id).checked&&(k===(CFG[jogo].k0||n)||id==='fPeso');
  const somas=L.map(c=>c.d.reduce((a,b)=>a+b,0)),smin=pct(somas,.05),smax=pct(somas,.95);
  const ult=L[L.length-1].d,qtd=Math.max(1,Math.min(50,parseInt($('qtd').value)||5));
  const peso=SIM?SIM.w:(on('fPeso')?freq:null),jogos=[];let falhou=false;
  for(let gi=0;gi<qtd;gi++){
    let g=null,bs=-1,cnt=0;
    for(let t=0;t<6000;t++){
      const c=sortear(min,max,k,peso);
      const pares=c.filter(x=>x%2===0).length,soma=c.reduce((a,b)=>a+b,0);
      if(on('fPar')){const [a,b]=CFG[jogo].par;if(pares<a||pares>b)continue}
      if(on('fSoma')&&(soma<smin||soma>smax))continue;
      if(jogo==='lotofacil'&&on('fRep')){const r=c.filter(x=>ult.includes(x)).length;if(r<7||r>10)continue}
      if(jogo!=='lotofacil'){
        if(on('fSeq')){let run=1,ok=true;for(let i=1;i<c.length;i++){run=c[i]===c[i-1]+1?run+1:1;if(run>2){ok=false;break}}if(!ok)continue}
        if(on('fPop')&&c.every(x=>x<=31))continue;
      }
      if(jogos.some(o=>o.join()===c.join()))continue;
      if(SIM){const q=SIM.score(c);if(q>bs){bs=q;g=c}if(++cnt<SIM.cand)continue;break}
      g=c;break;
    }
    if(!g){falhou=true;g=sortear(min,max,k,null)}
    if(jogo==='diadesorte')g.mes=1+Math.floor(Math.random()*12);
    jogos.push(g);
  }
  render(jogos,falhou,k,n);
}
function gerarCol(){
  const C=CFG[jogo],L=dados[jogo],{f}=calc(),d=parseInt($('kk').value)||0,q=Math.max(1,Math.min(50,parseInt($('qtd').value)||5)),jogos=[];
  let falhou=false;
  const pick=(i,m)=>{const w=C.ops.map((o,r)=>on('fPeso')?f[r][i]+1:1),r=[];while(r.length<m){let t=w.reduce((a,b)=>a+b,0)*Math.random(),x=0;for(;x<w.length-1;x++){t-=w[x];if(t<=0)break}r.push(C.ops[x]);w[x]=0}return C.ops.filter(o=>r.includes(o))};
  const mk=()=>{const cols=[...Array(C.col).keys()].sort(()=>Math.random()-.5).slice(0,d);return Array.from({length:C.col},(_,i)=>pick(i,cols.includes(i)?2:1))};
  for(let g=0;g<q;g++){
    let r=null;
    for(let t=0;t<3000&&!r;t++){
      const c=mk(),s=c.map(x=>x[0]);
      if(on('fSeq')){
        if(jogo==='loteca'){const x=s.filter(v=>v==='X').length;if(x<2||x>6)continue}
        else if(new Set(s).size<3||s.every((v,i)=>i===0||+v===+s[i-1]+1)||s.every((v,i)=>i===0||+v===+s[i-1]-1))continue;
      }
      if(jogos.some(o=>JSON.stringify(o)===JSON.stringify(c)))continue;
      r=c;
    }
    if(!r){falhou=true;r=mk()}
    jogos.push(r);
  }
  render(jogos,falhou,d,undefined);
}
function render(jogos,falhou,k,n){
  ultimosJogos=jogos;
  const s=$('saida');s.innerHTML='';
  jogos.forEach((g,i)=>{
    const d=document.createElement('div');d.className='game';
    d.innerHTML='<span class="tag">Jogo '+(i+1)+'</span>'+g.map(x=>'<span class="ball'+(CFG[jogo].col?' w':'')+'">'+pad(x)+'</span>').join('')+(g.mes?'<span class="tag" style="width:auto">Mês: '+MES[g.mes-1]+'</span>':'');
    s.appendChild(d);
  });
  if(falhou){const p=document.createElement('p');p.className='note';p.textContent='Alguns jogos não passaram em todos os filtros e foram gerados sem eles. Desmarque algum filtro.';s.appendChild(p)}
  if(k>n&&!CFG[jogo].k0){const p=document.createElement('p');p.className='note';p.textContent='Jogos com '+k+' números não usam os filtros estatísticos (eles só fazem sentido para apostas simples). Cada jogo cobre '+comb(k,n)+' combinações.';s.appendChild(p)}
  const nt={timemania:'Escolha o Time do Coração na hora de apostar.',diadesorte:'Escolha também o Mês de Sorte; aqui sugerimos um aleatório.'}[jogo];
  if(nt){const p=document.createElement('p');p.className='note';p.textContent=nt;s.appendChild(p)}
  $('acoesSaida').classList.remove('hidden');$('copiado').textContent='';
}
function copiar(){
  const t=ultimosJogos.map((g,i)=>'Jogo '+(i+1)+': '+g.map(pad).join(' ')+(g.mes?' | Mês: '+MES[g.mes-1]:'')).join('\n');
  (navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(()=>$('copiado').textContent='Copiado.').catch(()=>$('copiado').textContent='Não foi possível copiar.');
}

// ---------- simulação de modelos (ensemble) ----------
let busy=false;
const MODELOS=['Frequência total','Frequência recente (100)','Atraso','Ciclo (atraso ÷ intervalo médio)','Repetição (Markov)','Aleatório (referência)'];
function modelScores(L,t,C){
  const {min,max}=C,N=max+1,s=MODELOS.map(()=>new Float64Array(N));
  const cnt=new Float64Array(N),rec=new Float64Array(N),last=new Float64Array(N).fill(-1);
  const a1=new Float64Array(N),a0=new Float64Array(N),b1=new Float64Array(N),b0=new Float64Array(N);
  let prev=new Uint8Array(N);
  for(let i=0;i<t;i++){
    const cur=new Uint8Array(N);
    for(const x of L[i].d){cur[x]=1;cnt[x]++;last[x]=i;if(i>=t-100)rec[x]++}
    if(i>0)for(let x=min;x<=max;x++){if(prev[x]){a1[x]+=cur[x];a0[x]++}else{b1[x]+=cur[x];b0[x]++}}
    prev=cur;
  }
  for(let x=min;x<=max;x++){
    const gap=t-1-last[x],mean=t/(cnt[x]||1);
    s[0][x]=cnt[x];s[1][x]=rec[x];s[2][x]=gap;s[3][x]=gap/mean;
    s[4][x]=prev[x]?(a1[x]+1)/(a0[x]+2):(b1[x]+1)/(b0[x]+2);
    s[5][x]=Math.random();
  }
  return s;
}
function ordem(v,min,max){const ix=[];for(let x=min;x<=max;x++)ix.push(x);return ix.sort((p,q)=>v[q]-v[p])}
async function simular(k){
  const C=CFG[jogo],L=dados[jogo],{min,max,n}=C,N=max-min+1,R=$('relModelos');
  const T=Math.min(240,L.length-60);
  if(T<20){R.innerHTML='<p class="status err">Histórico curto demais para simular. Os jogos serão gerados sem a simulação.</p>';return null}
  const step=Math.max(1,Math.floor(T/80)),acc=MODELOS.map(()=>[]);let ev=0;
  for(let t=L.length-T;t<L.length;t+=step){
    const sc=modelScores(L,t,C),real=L[t].d;
    sc.forEach((v,m)=>acc[m].push(ordem(v,min,max).slice(0,n).filter(x=>real.includes(x)).length));
    if(++ev%6===0){R.innerHTML='<p class="status load">Simulando modelos no histórico… '+Math.round(100*(t-(L.length-T))/T)+'%</p>';await new Promise(r=>setTimeout(r))}
  }
  const p=n/N,mu=n*p,se=Math.sqrt(n*p*(1-p)*(N-n)/(N-1)/ev);
  const res=acc.map(a=>a.reduce((x,y)=>x+y,0)/a.length);
  const w=res.map((r,m)=>m<5&&r-mu>0?r-mu:0);let sw=w.reduce((x,y)=>x+y,0);
  if(!sw){for(let m=0;m<5;m++)w[m]=1;sw=5}
  const sc=modelScores(L,L.length,C),ens=new Float64Array(max+1);
  for(let m=0;m<5;m++){const o=ordem(sc[m],min,max);o.reverse().forEach((x,i)=>ens[x]+=w[m]/sw*i/(N-1))}
  const peso=Array.from(ens,v=>Math.round(v*40));
  const top=ordem(ens,min,max).slice(0,Math.min(12,N)).map(pad).join(' ');
  const W=Math.min(200,L.length),M=L.slice(-W).map(c=>{const u=new Uint8Array(max+1);c.d.forEach(x=>u[x]=1);return u});
  const score=c=>{let s=0;for(const u of M){let h=0;for(const x of c)h+=u[x];s+=h*h}return s};
  let h='<p class="status" style="margin:0 0 6px">Simulação: '+ev+' sorteios passados testados. Cada modelo escolheu seus '+n+' números usando só o que veio antes e foi conferido no sorteio seguinte. Acaso puro esperado: <b>'+mu.toFixed(2)+'</b> acertos (±'+se.toFixed(2)+').</p>';
  h+='<div style="overflow-x:auto"><table class="sim"><tr><th>Modelo</th><th>Média</th><th>Contra o acaso</th><th>Peso</th></tr>';
  res.forEach((r,m)=>{const d=r-mu,v=d>2*se?'acima (pode ser sorte)':d<-2*se?'abaixo':'≈ acaso';h+='<tr><td>'+MODELOS[m]+'</td><td>'+r.toFixed(2)+'</td><td>'+(d>=0?'+':'')+d.toFixed(2)+' · '+v+'</td><td>'+(m<5?Math.round(100*w[m]/sw)+'%':'-')+'</td></tr>'});
  h+='</table></div><p class="status">Números mais bem pontuados pelo conjunto: <b>'+top+'</b></p>';
  h+='<p class="note">Resultados dentro do ruído (≈ acaso) mostram que o modelo não prevê o sorteio. Cada jogo gerado é escolhido entre 40 candidatos pelo melhor desempenho nos últimos '+W+' concursos, o que descreve o passado e não aumenta a chance do próximo.</p>';
  R.innerHTML=h;
  return {w:peso,score,cand:40};
}
// ---------- preços, fechamento combinatório e geração em etapas ----------
const PRECO={lotofacil:3.5,megasena:6,quina:3,lotomania:3,duplasena:3,timemania:3.5,diadesorte:2.5,supersete:3,loteca:4};
const PREMIO={lotofacil:11,megasena:4,quina:2,duplasena:3,lotomania:16,timemania:3,diadesorte:4};
const MDEF={lotofacil:18,megasena:10,quina:10,duplasena:10,diadesorte:10};
const brl=v=>v.toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
const fmt=v=>Math.round(v).toLocaleString('pt-BR');
const pc=x=>{x|=0;x=(x-((x>>>1)&0x55555555))|0;x=((x&0x33333333)+((x>>>2)&0x33333333))|0;x=((x+(x>>>4))&0x0f0f0f0f)|0;return Math.imul(x,0x01010101)>>>24};
function subs(m,k,max){if(comb(m,k)>max)return null;const o=[];(function r(s,l,mk){if(!l){o.push(mk);return}for(let i=s;i<=m-l;i++)r(i+1,l-1,mk|(1<<i))})(0,k,0);return o}
function rndSubs(m,k,cnt){const st=new Set();let g=0;while(st.size<cnt&&g++<cnt*20){let mk=0,c=0;while(c<k){const i=Math.floor(Math.random()*m);if(!((mk>>i)&1)){mk|=1<<i;c++}}st.add(mk)}return [...st]}
// Fechamento: escolhe jogos (k dezenas) da base de m números tal que, se p dezenas sorteadas estiverem na base, algum jogo tenha >= q acertos.
function wheel(m,k,p,q,cap){
  let U=subs(m,p,4000);const exato=!!U;if(!U)U=rndSubs(m,p,4000);
  let Cn=subs(m,k,2000);if(!Cn)Cn=rndSubs(m,k,2000);
  const W=Math.ceil(U.length/32),cov=Cn.map(c=>{const b=new Uint32Array(W);for(let j=0;j<U.length;j++)if(pc(c&U[j])>=q)b[j>>5]|=1<<(j&31);return b});
  const un=new Uint32Array(W);for(let j=0;j<U.length;j++)un[j>>5]|=1<<(j&31);
  let left=U.length;const pick=[],prog=[];
  while(left>0&&pick.length<cap){
    let bi=-1,bv=0,empates=0;
    for(let i=0;i<Cn.length;i++){let s=0;const b=cov[i];for(let w=0;w<W;w++)s+=pc((b[w]&un[w])>>>0);if(s>bv){bv=s;bi=i;empates=1}else if(s===bv&&s>0&&Math.random()*++empates<1)bi=i}
    if(bi<0)break;
    for(let w=0;w<W;w++)un[w]=(un[w]&~cov[bi][w])>>>0;
    left-=bv;pick.push(Cn[bi]);prog.push(1-left/U.length);
  }
  return {pick,prog,exato,total:U.length,full:left===0};
}
// O fechamento pode precisar de menos jogos do que a pessoa pediu: completa até a quantidade pedida,
// sem repetir e escolhendo, entre vários sorteados, o que menos se parece com os já gerados.
function completar(jogos,base,min,max,n,qtd){
  const lista=[...jogos],vistos=new Set(lista.map(j=>j.join()));
  const todas=Array.from({length:max-min+1},(_,i)=>i+min);
  while(lista.length<qtd){
    let melhor=null,menor=Infinity;
    for(let t=0,validos=0;t<600&&validos<40;t++){
      // Se a base não tiver combinações suficientes, sorteia entre todos os números.
      const origem=t<300?base:todas,c=sortear(0,origem.length-1,n,null).map(i=>origem[i]).sort((a,b)=>a-b);
      if(vistos.has(c.join()))continue;
      validos++;
      const nota=lista.reduce((s,j)=>s+c.filter(x=>j.includes(x)).length**2,0);
      if(nota<menor){menor=nota;melhor=c}
    }
    if(!melhor)break;
    lista.push(melhor);vistos.add(melhor.join());
  }
  return lista;
}
// Simulação de Monte Carlo: chance de algum jogo ter >= q acertos, fechamento x jogos aleatórios do mesmo custo.
function mc(tk,min,max,n,q,S){
  const N=max-min+1,all=[];for(let x=min;x<=max;x++)all.push(x);
  const rt=tk.map(()=>{const s=new Set();while(s.size<n)s.add(min+Math.floor(Math.random()*N));return [...s]});
  const win=(T,d)=>T.some(t=>{let h=0;for(const x of t)h+=d[x];return h>=q});
  let a=0,b=0;
  for(let s=0;s<S;s++){
    const d=new Uint8Array(max+1),pl=all.slice();
    for(let i=0;i<n;i++){const j=i+Math.floor(Math.random()*(pl.length-i));const t=pl[i];pl[i]=pl[j];pl[j]=t;d[pl[i]]=1}
    if(win(tk,d))a++;if(win(rt,d))b++;
  }
  return [a/S,b/S];
}
const ETAPAS=['Pesquisa online dos resultados','Estatísticas históricas','Simulação dos modelos','Probabilidade e custo','Fechamento combinatório e validação','Geração dos jogos'];
function etapa(i){$('relProg').innerHTML='<p class="status" style="line-height:1.7">'+ETAPAS.map((t,j)=>(j<i?'✓ ':j===i?'▸ ':'○ ')+t).join('<br>')+'</p>'}
const tick=()=>new Promise(r=>setTimeout(r,30));
async function gerar(){
  if(CFG[jogo].col)return gerarCol();
  if(busy)return;busy=true;
  try{
    const C=CFG[jogo],{min,max,n}=C,N=max-min+1,fech=!C.k0&&$('metodo')&&$('metodo').value==='fech';
    const qtd=Math.max(1,Math.min(50,parseInt($('qtd').value)||5)),k=fech?n:(parseInt($('kk').value)||n);
    ['saida','relModelos','relFech'].forEach(i=>$(i).innerHTML='');
    etapa(0);if($('fAtu')&&$('fAtu').checked)await carregar(true);
    if(!dados[jogo]||!dados[jogo].length){$('relProg').innerHTML='<p class="status err">Baixe os concursos antes de gerar.</p>';return}
    etapa(1);await tick();const freq=calc().freq;
    etapa(2);const SIM=(fech||($('fSim')&&$('fSim').checked))?await simular(k):null;
    etapa(3);await tick();
    const ap=C.k0?1:comb(k,n),tot=comb(N,n);
    const nj=x=>x+(x===1?' jogo':' jogos');
    const pcTxt=x=>'<p class="status"><b>Probabilidade e custo.</b> Cada aposta simples tem chance de 1 em '+fmt(tot)+' no prêmio máximo. '+nj(x)+' somam '+x*ap+' aposta(s) simples: chance conjunta de cerca de 1 em '+fmt(tot/(x*ap))+'. Custo estimado: <b>'+brl(x*ap*PRECO[jogo])+'</b> (preço unitário de '+brl(PRECO[jogo])+'; confira o valor atual na lotérica).</p>';
    let h=pcTxt(qtd);
    if(fech){
      etapa(4);await tick();
      const m=+$('mBase').value,p=+$('pPrem').value,q=+$('qGar').value;
      if(q>p||p>n||m<n||m>22){$('relProg').innerHTML='<p class="status err">Parâmetros inválidos: a garantia (q) não pode passar da premissa (p).</p>';return}
      // A base é sorteada a cada geração, com um leve peso para os números mais bem pontuados.
      const pool=sortear(min,max,m,SIM?SIM.w:freq);
      const Wh=wheel(m,n,p,q,500),mostrar=Wh.pick.slice(0,qtd);
      const doFechamento=mostrar.map(mk=>pool.filter((_,i)=>(mk>>i)&1));
      const jogos=completar(doFechamento,pool,min,max,n,qtd),extras=jogos.length-doFechamento.length;
      const cobr=Wh.prog[mostrar.length-1]||0;
      let pp=0;for(let j=p;j<=n;j++)pp+=(n-j>N-m?0:comb(m,j)*comb(N-m,n-j))/tot;
      const S=30000,[a,b]=mc(doFechamento,min,max,n,q,S),sa=Math.sqrt(a*(1-a)/S),sb=Math.sqrt(b*(1-b)/S),ruido=Math.abs(a-b)<2*Math.sqrt(sa*sa+sb*sb);
      h=pcTxt(jogos.length)+'<p class="status"><b>Fechamento.</b> Base de '+m+' números (sorteada nesta geração): <b>'+pool.map(pad).join(' ')+'</b>. Garantia: se '+p+' das '+n+' dezenas sorteadas estiverem na base, algum jogo terá pelo menos '+q+' acertos. A premissa é rara: chance de 1 em '+fmt(1/pp)+'.</p>';
      h+='<p class="status">'+(Wh.full?'A garantia completa exige <b>'+nj(Wh.pick.length)+'</b> ('+brl(Wh.pick.length*PRECO[jogo])+'). ':'Mesmo com '+nj(Wh.pick.length)+' a cobertura total não foi atingida. ')+(extras?'Os primeiros '+nj(mostrar.length)+' fazem o fechamento e os outros '+extras+' completam a quantidade pedida. O fechamento':'Mostrando '+nj(mostrar.length)+', que')+': cobre <b>'+(cobr*100).toFixed(1)+'%</b> das '+fmt(Wh.total)+' combinações da premissa'+(Wh.exato?' (verificação exaustiva: todas foram testadas).':' (amostra de 4.000 combinações; reduza a base para uma verificação exaustiva).')+'</p>';
      h+='<p class="status"><b>Simulação de cobertura</b> ('+fmt(S)+' sorteios aleatórios): chance de algum jogo fazer pelo menos '+q+' acertos = <b>'+(a*100).toFixed(2)+'%</b> com o fechamento contra <b>'+(b*100).toFixed(2)+'%</b> com '+nj(doFechamento.length)+' aleatórios do mesmo custo. '+(ruido?'A diferença está dentro do ruído estatístico.':a<b?'O fechamento ficou abaixo do aleatório: concentrar os jogos em uma base reduz a cobertura geral fora da premissa.':'O fechamento ficou acima do aleatório, por espalhar melhor os acertos entre os jogos, e não por prever números.')+'</p>';
      h+='<p class="note">O fechamento organiza a cobertura e dá garantia só dentro da premissa acima. Ele não torna nenhum número mais provável e não garante prêmio.</p>';
      etapa(5);await tick();render(jogos,false,n,n);
    }else{etapa(5);await tick();gerarCore(SIM)}
    etapa(6);$('relFech').innerHTML=h;
  }finally{busy=false}
}
function fillP(){const n=CFG[jogo].n,q=+$('qGar').value;$('pPrem').innerHTML='';for(let p=q;p<=n;p++)$('pPrem').innerHTML+='<option value="'+p+'"'+(p===n?' selected':'')+'>'+p+(p===n?' (todas)':'')+'</option>'}
function selMetodo(){const f=$('metodo').value==='fech';$('parFech').style.display=f?'':'none';$('kk').disabled=f}
const _mf=montarFiltros;
montarFiltros=function(){
  _mf();
  const C=CFG[jogo];if(C.col)return;
  const c=(id,t,s)=>'<label class="chk"><input type="checkbox" id="'+id+'" checked><span>'+t+'<small>'+s+'</small></span></label>';
  let h='';
  if(!C.k0){
    const mo=[];for(let i=C.n+1;i<=Math.min(C.max,22);i++)mo.push('<option value="'+i+'"'+(i===MDEF[jogo]?' selected':'')+'>'+i+' números</option>');
    const qo=[];for(let i=PREMIO[jogo];i<=C.n;i++)qo.push('<option value="'+i+'">'+i+' acertos'+(i===PREMIO[jogo]?' (faixa mínima premiada)':'')+'</option>');
    h='<div class="row"><label>Método<select id="metodo" onchange="selMetodo()"><option value="fech">Fechamento por cobertura (recomendado)</option><option value="sort">Sorteio com filtros</option></select></label></div>'
     +'<div id="parFech"><div class="row"><label>Base de números<select id="mBase">'+mo.join('')+'</select></label><label>Garantia mínima<select id="qGar" onchange="fillP()">'+qo.join('')+'</select></label></div><div class="row"><label>Premissa: sorteadas dentro da base<select id="pPrem"></select></label></div><p class="note">No fechamento cada jogo é uma aposta simples, e é gerada a quantidade de jogos pedida acima. Se o fechamento precisar de menos, o restante é completado com outros jogos.</p></div>';
  }
  $('filtros').innerHTML=h+$('filtros').innerHTML+c('fAtu','Atualizar resultados online antes de gerar','Baixa os concursos mais recentes. Se falhar, usa os que já estão carregados.')+c('fSim','Simular 5 modelos antes de gerar','No fechamento a simulação sempre roda. No sorteio com filtros ela escolhe entre 40 candidatos.');
  if(!C.k0){fillP();selMetodo()}
};

// ---------- reconhecimento de comprovantes por foto (OCR) ----------
let workerOCR=null, ocrBusy=false;
function abrirLeitorComprovante(){
  const p=$('ocrPanel');p.classList.toggle('hidden');
  if(p.classList.contains('hidden'))fecharCamera();
}
// ---------- câmera ----------
let fluxoCamera=null, pedidoCamera=0;
function avisoFoto(texto,cls){const st=$('ocrStatus');st.textContent=texto;st.className='status '+(cls||'')}
function fecharCamera(){
  pedidoCamera++;
  if(fluxoCamera)fluxoCamera.getTracks().forEach(t=>t.stop());
  fluxoCamera=null;$('cameraVideo').srcObject=null;$('cameraBox').classList.add('hidden');$('btnCapturar').disabled=true;
}
async function abrirCamera(){
  if(ocrBusy){avisoFoto('Aguarde a leitura da imagem anterior.');return}
  // Sem acesso direto à câmera (página sem HTTPS ou navegador antigo): usa a câmera do sistema.
  if(!navigator.mediaDevices||!navigator.mediaDevices.getUserMedia){$('fotoCamera').click();return}
  fecharCamera();const pedido=pedidoCamera;
  avisoFoto('Autorize o uso da câmera quando o navegador pedir…','load');
  try{
    const fluxo=await navigator.mediaDevices.getUserMedia({audio:false,video:{facingMode:{ideal:'environment'},width:{ideal:2560},height:{ideal:1440}}});
    // A pessoa pode ter cancelado enquanto o navegador pedia a permissão.
    if(pedido!==pedidoCamera){fluxo.getTracks().forEach(t=>t.stop());return}
    fluxoCamera=fluxo;const v=$('cameraVideo');v.srcObject=fluxo;$('cameraBox').classList.remove('hidden');
    await v.play();$('btnCapturar').disabled=false;
    avisoFoto('Enquadre os números do comprovante e toque em Capturar foto.');
    $('cameraBox').scrollIntoView({behavior:'smooth',block:'nearest'});
  }catch(e){
    fecharCamera();
    const msg={NotAllowedError:'A câmera não foi autorizada. Libere a permissão nas configurações do navegador para este site, ou use Enviar da galeria.',NotFoundError:'Nenhuma câmera foi encontrada neste aparelho. Use Enviar da galeria.',NotReadableError:'A câmera está sendo usada por outro programa. Feche-o e tente de novo.'}[e&&e.name];
    avisoFoto(msg||'Não foi possível abrir a câmera. Use Enviar da galeria.','err');
  }
}
function capturarFoto(){
  const v=$('cameraVideo');if(!fluxoCamera||!v.videoWidth)return;
  const c=document.createElement('canvas');c.width=v.videoWidth;c.height=v.videoHeight;c.getContext('2d').drawImage(v,0,0);
  fecharCamera();
  c.toBlob(b=>{if(b)lerArquivoOCR(b);else avisoFoto('Não foi possível capturar a foto. Tente novamente.','err')},'image/jpeg',.95);
}
window.addEventListener('pagehide',()=>fecharCamera());
function normalizarTextoOCR(t){
  return String(t||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
}
function identificarModalidade(texto){
  const t=normalizarTextoOCR(texto).replace(/[^a-z0-9]+/g,' ');
  const nomes={megasena:/\bmega ?sena\b/,lotofacil:/\bloto ?facil\b/,lotomania:/\blotomania\b/,duplasena:/\bdupla ?sena\b/,quina:/\bquina\b/,loteca:/\bloteca\b/,timemania:/\btimemania\b/,supersete:/\bsuper ?sete\b/,diadesorte:/\bdia de ?sorte\b/};
  for(const [chave,re] of Object.entries(nomes))if(re.test(t))return chave;
  return null;
}
// A impressora da lotérica corta o zero (Ø) e o leitor confunde com @, 4, 6 ou 9.
// Acha cada caractere com traço diagonal no meio e redesenha um zero limpo no lugar.
function limparZeroCortado(ctx,d,W,H){
  const tinta=new Uint8Array(W*H),visto=new Uint8Array(W*H),zeros=[];
  for(let i=0;i<W*H;i++)tinta[i]=d[i*4]<128?1:0;
  for(let ini=0;ini<W*H;ini++){
    if(!tinta[ini]||visto[ini])continue;
    const pilha=[ini],pix=[];visto[ini]=1;let x0=W,x1=0,y0=H,y1=0;
    while(pilha.length){
      const i=pilha.pop(),x=i%W,y=(i-x)/W;pix.push(i);
      if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const a=x+dx,b=y+dy,j=b*W+a;
        if(a>=0&&a<W&&b>=0&&b<H&&tinta[j]&&!visto[j]){visto[j]=1;pilha.push(j)}
      }
    }
    const w=x1-x0+1,h=y1-y0+1;
    if(h<18||h>220||w<h*.5||w>h*1.4)continue;
    const m=new Uint8Array(w*h);for(const i of pix)m[(((i/W)|0)-y0)*w+(i%W)-x0]=1;
    // Proporção de tinta numa janela em volta do ponto (fx,fy) do caractere.
    const area=(fx,fy,rx=.07,ry=.07)=>{let t=0,n=0;for(let y=Math.floor((fy-ry)*h);y<=(fy+ry)*h;y++)for(let x=Math.floor((fx-rx)*w);x<=(fx+rx)*w;x++)if(x>=0&&x<w&&y>=0&&y<h){n++;t+=m[y*w+x]}return n?t/n:0};
    const diagonal=[[.38,.62],[.5,.5],[.62,.38]].every(([x,y])=>area(x,y)>.3);
    const vazios=area(.34,.3)<.3&&area(.66,.7)<.3;
    const lados=area(.12,.5,.12,.06)>.3&&area(.88,.5,.12,.06)>.3;
    if(diagonal&&vazios&&lados)zeros.push([x0,y0,w,h]);
  }
  ctx.fillStyle='#fff';ctx.strokeStyle='#000';
  for(const [x,y,w,h] of zeros){
    const e=Math.max(2,w*.17);ctx.fillRect(x,y,w,h);ctx.lineWidth=e;
    ctx.beginPath();ctx.ellipse(x+w/2,y+h/2,Math.max(1,w*.4-e/2),Math.max(1,(h-e)/2),0,0,2*Math.PI);ctx.stroke();
  }
}
// modo 'cinza' realça o contraste; modo 'pb' usa limiar local (ajuda com sombra e impressão fraca).
function prepararImagemOCR(img,rot,modo,lado=2400,limiar=.85){
  const maior=Math.max(img.naturalWidth,img.naturalHeight);
  const escala=Math.min(2.5,lado/maior);
  const w=Math.max(1,Math.round(img.naturalWidth*escala)),h=Math.max(1,Math.round(img.naturalHeight*escala));
  const c=document.createElement('canvas');c.width=(rot%2)?h:w;c.height=(rot%2)?w:h;
  const x=c.getContext('2d',{willReadFrequently:true});
  x.translate(c.width/2,c.height/2);x.rotate(rot*Math.PI/2);x.drawImage(img,-w/2,-h/2,w,h);
  const W=c.width,H=c.height,im=x.getImageData(0,0,W,H),d=im.data,g=new Uint8Array(W*H),hist=new Uint32Array(256);
  for(let i=0;i<g.length;i++){g[i]=Math.round(.299*d[i*4]+.587*d[i*4+1]+.114*d[i*4+2]);hist[g[i]]++}
  const corte=q=>{let s=0;for(let v=0;v<256;v++){s+=hist[v];if(s>=q*g.length)return v}return 255};
  const lo=corte(.01),faixa=Math.max(1,corte(.99)-lo);
  let soma=null;
  if(modo==='pb'){
    soma=new Float64Array((W+1)*(H+1));
    for(let y=0;y<H;y++){let linha=0;for(let px=0;px<W;px++){linha+=g[y*W+px];soma[(y+1)*(W+1)+px+1]=soma[y*(W+1)+px+1]+linha}}
  }
  const r=Math.max(12,Math.round(Math.max(W,H)/80));
  for(let y=0;y<H;y++)for(let px=0;px<W;px++){
    const i=y*W+px;let v;
    if(soma){
      const x0=Math.max(0,px-r),x1=Math.min(W,px+r+1),y0=Math.max(0,y-r),y1=Math.min(H,y+r+1);
      const media=(soma[y1*(W+1)+x1]-soma[y0*(W+1)+x1]-soma[y1*(W+1)+x0]+soma[y0*(W+1)+x0])/((x1-x0)*(y1-y0));
      v=g[i]<media*limiar?0:255;
    }else v=Math.max(0,Math.min(255,(g[i]-lo)*255/faixa));
    d[i*4]=d[i*4+1]=d[i*4+2]=v;d[i*4+3]=255;
  }
  x.putImageData(im,0,0);
  if(modo==='pb'){x.setTransform(1,0,0,1,0,0);limparZeroCortado(x,d,W,H)}
  return c;
}
// Lê uma linha como aposta: dezenas de 2 dígitos, com rótulo opcional (A, B, C...) no início.
function dezenasDaLinhaOCR(texto,C){
  const partes=String(texto||'').trim().split(/[\s\-–—.,;|*_·•()\[\]]+/).filter(Boolean);
  const nums=[];let ruido=0,rotulo=false;
  partes.forEach((p,i)=>{
    if(i===0&&/^[A-Za-z]$/.test(p)){rotulo=true;return}
    if(i===0&&/^[A-Za-z]\d\d$/.test(p)){rotulo=true;p=p.slice(1)}
    // Troca letras que o leitor costuma confundir com dígitos, só em blocos de 2 caracteres com algum dígito.
    if(p.length===2&&/\d/.test(p))p=p.replace(/[OoQD]/g,'0').replace(/[Il!]/g,'1').replace(/[Ss]/g,'5').replace(/B/g,'8');
    if(/^(\d\d)+$/.test(p)&&p.length<=16){for(const t of p.match(/\d\d/g)){const n=+t;if(n>=C.min&&n<=C.max&&!nums.includes(n))nums.push(n);else ruido++}}
    else ruido++;
  });
  return {nums,ruido,rotulo}; // na ordem impressa
}
function emOrdem(v){
  const seq=[];
  v.forEach((n,i)=>{let melhor=[];for(let j=0;j<i;j++)if(v[j]<n&&seq[j].length>melhor.length)melhor=seq[j];seq.push([...melhor,n])});
  return seq.reduce((a,b)=>b.length>a.length?b:a,[]);
}
function candidatosOCR(data,C,chave=jogo){
  const linhas=(data.lines||[]).map(l=>({texto:l.text||'',conf:l.confidence||0}));
  const candidatos=[];
  if(C.col){
    for(const l of linhas){
      const t=String(l.texto||'');
      if(/\d{6,}|concurso|validade|premio|valor|aposta|total|data|hora|caixa|loteria|autentic|recibo|comprovante|sorteio/i.test(t))continue;
      let valores=[];
      if(chave==='supersete')valores=(t.match(/(?<![A-Z0-9])[0-9](?![A-Z0-9])/gi)||[]).map(String);
      if(chave==='loteca')valores=(t.match(/(?<![A-Z0-9])[12X](?![A-Z0-9])/gi)||[]).map(x=>x.toUpperCase());
      if(valores.length===C.col&&valores.every(v=>C.ops.includes(v)))candidatos.push({nums:valores,conf:l.conf,texto:t});
    }
  }else{
    // Uma aposta longa (ex.: Lotofácil) é impressa em 2 ou mais linhas. Como as dezenas saem em
    // ordem crescente, a linha seguinte é continuação se começa acima da última dezena anterior.
    const apostas=[];let atual=null;
    for(const l of linhas){
      const {nums,ruido,rotulo}=dezenasDaLinhaOCR(l.texto,C);
      // Restos do fundo do papel não interrompem a aposta.
      if(!nums.length||ruido>Math.max(2,nums.length/2))continue;
      if(atual&&!rotulo&&(atual.ultima>=8||C.n>10)&&nums[0]>atual.nums[atual.nums.length-1]&&atual.nums.length+nums.length<=C.kmax){
        atual.nums.push(...nums);atual.ultima=nums.length;atual.ruido+=ruido;atual.conf=Math.min(atual.conf,l.conf);
      }else apostas.push(atual={nums:[...nums],ultima:nums.length,ruido,conf:l.conf});
    }
    for(const aposta of apostas){
      // As dezenas são impressas em ordem crescente: o que quebra a ordem é erro de leitura.
      const nums=emOrdem(aposta.nums),{conf}=aposta,ruido=aposta.ruido+aposta.nums.length-nums.length;
      if(nums.length>C.kmax)continue;
      // Apostas com uma ou duas dezenas faltando são mostradas para a pessoa completar.
      if(nums.length>=C.n&&ruido<=3)candidatos.push({nums,conf});
      else if(nums.length>=Math.max(4,C.n-2)&&nums.length<C.n&&ruido<=C.n-nums.length+1)candidatos.push({nums,conf,incompleta:true});
    }
  }
  const unicos=new Map();
  candidatos.forEach(c=>unicos.set(c.nums.join(','),c));
  return [...unicos.values()].slice(0,20);
}
// Junta as leituras da mesma aposta (dezenas quase iguais) e fica com a mais repetida.
function combinarLeituras(leituras){
  const base=[...leituras].sort((a,b)=>b.filter(c=>!c.incompleta).length-a.filter(c=>!c.incompleta).length||b.length-a.length);
  const grupos=[];
  // Apostas da mesma leitura são sempre apostas diferentes, mesmo que parecidas.
  for(const lista of base)for(const c of lista){
    const g=grupos.find(g=>{if(g.some(x=>lista.includes(x)))return false;const r=g[0].nums,iguais=c.nums.filter(n=>r.includes(n)).length;return iguais>=.8*Math.max(r.length,c.nums.length)});
    if(g)g.push(c);else grupos.push([c]);
  }
  return grupos.map(g=>{
    const votos={};g.forEach(c=>c.nums.forEach(n=>votos[n]=(votos[n]||0)+1));
    const nota=c=>c.nums.reduce((t,n)=>t+votos[n],0)/c.nums.length+c.conf/1000;
    const completas=g.filter(c=>!c.incompleta);
    return (completas.length?completas:g).sort((a,b)=>nota(b)-nota(a))[0];
  }).filter((c,_,todas)=>!c.incompleta||!todas.some(o=>!o.incompleta&&c.nums.every(n=>o.nums.includes(n))));
}
async function obterWorkerOCR(statusEl){
  if(workerOCR)return workerOCR;
  if(!window.Tesseract)throw new Error('A biblioteca de reconhecimento não carregou. Verifique sua conexão com a internet.');
  workerOCR=await Tesseract.createWorker('por+eng',1,{logger:m=>{
    if(m.status==='recognizing text')statusEl.textContent='Reconhecendo os números… '+Math.round((m.progress||0)*100)+'%';
  }});
  return workerOCR;
}
async function lerComprovanteOCR(event){
  const file=event.target.files&&event.target.files[0];
  event.target.value='';
  if(file){fecharCamera();await lerArquivoOCR(file)}
}
async function lerArquivoOCR(file){
  const st=$('ocrStatus'),review=$('ocrReview');
  if(!file.type.startsWith('image/')){st.textContent='Selecione uma imagem válida.';st.className='status err';return;}
  if(ocrBusy){st.textContent='Aguarde a leitura da imagem anterior.';return;}
  ocrBusy=true;review.classList.add('hidden');review.innerHTML='';$('meuJogo').value='';$('saidaConf').innerHTML='';
  st.textContent='Preparando a foto para reconhecimento…';st.className='status load';
  const url=URL.createObjectURL(file);
  try{
    const img=new Image();
    await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(new Error('Não foi possível abrir esta imagem. Envie em JPG ou PNG.'));img.src=url;});
    const worker=await obterWorkerOCR(st);let melhor=null,nomeLido=null;
    for(let rot=0;rot<4;rot++){
      const porJogo={};
      // Várias resoluções e sensibilidades: a impressão térmica varia muito de foto para foto.
      for(const [modo,psm,lado,limiar] of [['pb','11',1600,.9],['pb','6',1600,.85],['pb','11',2000,.85],['pb','4',2000,.85],['pb','11',1100,.9],['cinza','6',2400]]){
        st.textContent='Analisando a foto (orientação '+(rot+1)+' de 4)…';
        await worker.setParameters({preserve_interword_spaces:'1',tessedit_pageseg_mode:psm});
        const {data}=await worker.recognize(prepararImagemOCR(img,rot,modo,lado,limiar));
        const lido=identificarModalidade(data.text);if(lido)nomeLido=lido;
        // Sem o nome do jogo na foto: tenta Lotofácil (formato inconfundível), a aba aberta e a Mega-Sena.
        for(const chave of lido?[lido]:[...new Set(['lotofacil',jogo,'megasena'])]){
          const lista=candidatosOCR(data,CFG[chave],chave);
          if(!lista.length)continue;
          (porJogo[chave]=porJogo[chave]||[]).push(lista);
          break;
        }
      }
      // Sem nome impresso, 13+ dezenas crescentes até 25 indicam Lotofácil; as linhas soltas não são Mega-Sena.
      if(!nomeLido&&porJogo.lotofacil){for(const k of Object.keys(porJogo))if(k!=='lotofacil')delete porJogo[k];if(melhor&&melhor.chave!=='lotofacil')melhor=null}
      for(const [chave,leituras] of Object.entries(porJogo)){
        const lista=CFG[chave].col?leituras[0]:combinarLeituras(leituras);
        const pontos=lista.reduce((s,c)=>s+(c.incompleta?c.conf/4:100+c.conf),0)+(chave===nomeLido?500:0);
        if(!melhor||pontos>melhor.pontos)melhor={chave,lista,pontos};
      }
      // Só para depois de todas as leituras desta orientação, para não perder um dos jogos.
      if(melhor&&melhor.lista.some(c=>!c.incompleta&&c.conf>=60))break;
    }
    // O nome do jogo pode ter sido lido numa tentativa e as dezenas em outra.
    if(melhor&&nomeLido&&melhor.chave!==nomeLido)melhor=null;
    if(!melhor){
      st.textContent='Não consegui ler as dezenas com segurança. Tire a foto mais de perto, reta, com boa luz e sem reflexo, ou digite os números no campo abaixo.';st.className='status err';return;
    }
    if(jogo!==melhor.chave)aba(melhor.chave);
    $('meuJogo').value=melhor.lista.map(c=>c.nums.map(pad).join(' ')).join('\n');
    const faltando=melhor.lista.map((c,i)=>c.incompleta?i+1:0).filter(Boolean);
    st.textContent='Leitura concluída. Verifique os números antes de enviar para conferência.';st.className='status ok';
    review.innerHTML='<b>'+CFG[melhor.chave].nome+': confira os números com o seu comprovante</b><p class="status">Os números foram escritos no campo abaixo, um jogo por linha. A leitura pode errar: compare cada dezena, corrija o que for preciso e depois toque em <b>Enviar para conferência</b>.</p>'
      +(faltando.length?'<p class="status err">Faltam dezenas na(s) linha(s) '+faltando.join(', ')+'. Complete antes de enviar.</p>':'');
    review.classList.remove('hidden');
    $('meuJogo').scrollIntoView({behavior:'smooth',block:'center'});
  }catch(e){console.error(e);st.textContent=e&&e.message?e.message:'Não foi possível reconhecer esta imagem. Tente outra foto.';st.className='status err';}
  finally{URL.revokeObjectURL(url);ocrBusy=false;}
}

// ---------- conferidor ----------
// Cada linha do campo é um jogo, e cada jogo ganha o seu próprio resultado completo.
function detalheCol(linha){
  const C=CFG[jogo],L=dados[jogo],m=(linha.toUpperCase().match(/[0-9X]/g)||[]);
  if(m.length!==C.col||m.some(v=>!C.ops.includes(v)))return '<p class="status err">Informe '+C.col+' palpites ('+(jogo==='loteca'?'1, X ou 2':'dígitos de 0 a 9')+').</p>';
  const h=c=>c.d.filter((v,i)=>v===m[i]).length;let b=null;
  L.forEach(c=>{if(!b||h(c)>h(b))b=c});
  let html='<p class="status">Seu jogo: '+m.join(' ')+'</p><p class="status">Melhor resultado em '+L.length+' concursos: <b>'+h(b)+' acertos</b> (concurso '+b.num+').</p><p class="status" style="margin-bottom:4px">Últimos 5 concursos:</p>';
  L.slice(-5).reverse().forEach(c=>{html+='<div class="game"><span class="tag">'+c.num+'</span>'+c.d.map((x,i)=>'<span class="ball w'+(x===m[i]?' hit':' dim')+'">'+x+'</span>').join('')+'</div>'});
  return html;
}
function detalheNumeros(linha){
  const {min,max,n}=CFG[jogo],L=dados[jogo];
  const nums=[...new Set((linha.match(/\d+/g)||[]).map(Number))].filter(x=>x>=min&&x<=max).sort((a,b)=>a-b);
  if(nums.length<n)return '<p class="status err">Informe pelo menos '+n+' números entre '+min+' e '+max+'. Lidos: '+(nums.map(pad).join(' ')||'nenhum')+'.</p>';
  const hits=c=>c.d.filter(x=>nums.includes(x));
  let melhor={h:-1};const dist={};
  L.forEach(c=>{const h=hits(c).length;dist[h]=(dist[h]||0)+1;if(h>melhor.h)melhor={h,c}});
  let html='<p class="status">Seu jogo: '+nums.map(pad).join(' ')+'</p><p class="status">Melhor resultado em '+L.length+' concursos: <b>'+melhor.h+' acertos</b> (concurso '+melhor.c.num+').</p>';
  html+='<p class="status">Distribuição de acertos: '+Object.keys(dist).sort((a,b)=>b-a).map(h=>h+' → '+dist[h]+'x').join(' · ')+'</p>';
  html+='<p class="status" style="margin-bottom:4px">Últimos 5 concursos:</p>';
  L.slice(-5).reverse().forEach(c=>{
    html+='<div class="game"><span class="tag">'+c.num+'</span>'+c.d.map(x=>'<span class="ball'+(nums.includes(x)?' hit':' dim')+'">'+pad(x)+'</span>').join('')+'</div>';
  });
  return html;
}
async function conferir(){
  const out=$('saidaConf');
  if(!dados[jogo]){
    out.innerHTML='<p class="status load">Baixando os resultados para conferir…</p>';
    await carregar(true);
    if(!dados[jogo]){out.innerHTML='<p class="status err">Não foi possível baixar os resultados. Verifique a conexão e tente novamente.</p>';return}
  }
  const linhas=$('meuJogo').value.split('\n').filter(x=>x.trim()),detalhe=CFG[jogo].col?detalheCol:detalheNumeros;
  if(linhas.length<2){out.innerHTML=detalhe(linhas[0]||'');return}
  out.innerHTML=linhas.map((l,i)=>'<section class="jogo-conf"><h3>Jogo '+(i+1)+' de '+linhas.length+'</h3>'+detalhe(l)+'</section>').join('');
}

if(location.protocol==='file:'){var av=$('avisoLocal');av.style.display='block';av.textContent='⚠️ Você abriu o app como ARQUIVO salvo. Em muitos celulares o navegador bloqueia a busca dos resultados assim. Para funcionar certinho, abra pelo LINK online no Chrome ou Safari.';}
$('tabs').innerHTML=Object.keys(CFG).map(k=>'<button class="tab'+(k===jogo?' on':'')+'" id="t-'+k+'" onclick="aba(\''+k+'\')">'+CFG[k].nome+'</button>').join('');
montarFiltros();
carregar(false);
