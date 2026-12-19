// Aurum · Agent drawer: Requests, Rules and History.
// Runs in the browser on useaurum.dev/agent. Your agent prepares a request; Aurum decodes it, simulates it on Robinhood Chain and checks your rules before your wallet signs.
(()=>{
const RPC='https://rpc.mainnet.chain.robinhood.com',EXP='https://robinhoodchain.blockscout.com',CID=4663;
const WETH='0x0bd7d308f8e1639fab988df18a8011f41eacad73',USDG='0x5fc5360d0400a0fd4f2af552add042d716f1d168',DEAD='0x000000000000000000000000000000000000dEaD';
const IN="width:100%;height:50px;background:#0a0a09;border:1px solid #2e2c28;border-radius:12px;padding:10px 14px;color:var(--ink);font:18px 'IBM Plex Mono',monospace;box-sizing:border-box";
const LB='font-size:16px;text-transform:none;letter-spacing:0;display:block;text-align:left';
const BUB='white-space:pre-wrap;word-break:break-word;margin:0;font:17px/1.55 "IBM Plex Mono",monospace;text-align:left';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const low=a=>String(a||'').toLowerCase(),sh=a=>a?a.slice(0,6)+'…'+a.slice(-4):'';
const day=()=>new Date().toISOString().slice(0,10),utc=t=>new Date(t).toISOString().replace('T',' ').slice(0,19)+' UTC';
const rd=(k,d)=>{try{return JSON.parse(localStorage.getItem(k)||'null')??d}catch{return d}},wr=(k,v)=>{try{localStorage.setItem(k,JSON.stringify(v))}catch{}};
const KR='aurum-agent-rules',KH='aurum-agent-hist',KD='aurum-agent-day';
const g={raw:'',req:null,an:null,acct:null,busy:false,msg:'',kind:'',cf:false};
const rules=()=>({mode:'writes',eth:'0.01',usdg:'25',...rd(KR,{})});
let VM,pc;async function chain(){if(pc)return;VM={...(await import('https://cdn.jsdelivr.net/npm/viem@2.21.54/+esm'))};pc=VM.createPublicClient({transport:VM.http(RPC,{timeout:25000,retryCount:2})})}
const eth=()=>window.ethereum;
function say(t,k){g.msg=t||'';g.kind=k||'';draw()}
function spent(){const d=rd(KD,{});return d.day===day()?d:{day:day(),eth:'0',usdg:'0'}}
function hist(e){const a=rd(KH,[]);a.push({t:Date.now(),...e});wr(KH,a.slice(-200))}
function parse(s){s=String(s||'').trim();const m=s.match(/[#&?]req=([A-Za-z0-9_-]+)/);let j;
 try{if(m||/^[A-Za-z0-9_-]{20,}$/.test(s)){const b=(m?m[1]:s).replace(/-/g,'+').replace(/_/g,'/');j=JSON.parse(decodeURIComponent(escape(atob(b))))}else j=JSON.parse(s)}catch{throw new Error('This is not an Aurum request. Paste the link or code your agent gave you.')}
 if(!j||!/^0x[0-9a-fA-F]{40}$/.test(j.to||''))throw new Error('The request has no valid "to" address.');
 if(j.chain!=null&&Number(j.chain)!==CID)throw new Error('This request is for another chain. Aurum only signs on Robinhood Chain.');
 const data=j.data==null||j.data===''?'0x':String(j.data);if(!/^0x([0-9a-fA-F]{2})*$/.test(data))throw new Error('The request data is not valid hex.');
 let value;try{value=BigInt(j.value==null||j.value===''?0:j.value)}catch{throw new Error('The request value is not a number.')}if(value<0n)throw new Error('The request value is negative.');
 return{to:j.to,data,value,note:String(j.note||'').slice(0,280),from:j.from?String(j.from):null}}
const SIG={'0xa9059cbb':'transfer','0x095ea7b3':'approve','0xd0e30db0':'deposit','0x2e1a7d4d':'withdraw'};
function decode(r){const s=r.data.slice(0,10),o={kind:'call',lines:[],token:null,amt:null,ethv:r.value,flags:[]};const t=low(r.to);
 const sym=t===USDG?'USDG':t===WETH?'WETH':'token '+sh(r.to),dec=t===USDG?6:18;
 if(r.data==='0x'){o.kind='send';o.lines.push(`Send ${VM.formatEther(r.value)} ETH to ${r.to}`);return o}
 const f=SIG[s];const args=r.data.slice(10);const w=i=>args.slice(i*64,i*64+64);
 if(f==='transfer'&&args.length>=128){const to='0x'+w(0).slice(24),v=BigInt('0x'+w(1));o.kind='transfer';o.token=t;o.amt=v;o.lines.push(`Send ${t===USDG||t===WETH?VM.formatUnits(v,dec):v.toString()+' (raw units)'} ${sym} to ${VM.getAddress(to)}`);if(!(t===USDG||t===WETH))o.flags.push('unknown');}
 else if(f==='approve'&&args.length>=128){const sp='0x'+w(0).slice(24),v=BigInt('0x'+w(1));o.kind='approve';o.token=t;o.amt=v;o.lines.push(`Allow ${VM.getAddress(sp)} to spend ${v>=2n**255n?'UNLIMITED':t===USDG||t===WETH?VM.formatUnits(v,dec):v.toString()+' (raw units)'} ${sym}`);if(v>=2n**255n)o.flags.push('unlimited')}
 else if(f==='deposit'&&t===WETH){o.kind='wrap';o.lines.push(`Wrap ${VM.formatEther(r.value)} ETH into WETH`)}
 else if(f==='withdraw'&&t===WETH&&args.length>=64){const v=BigInt('0x'+w(0));o.kind='unwrap';o.lines.push(`Unwrap ${VM.formatEther(v)} WETH into ETH`)}
 else{o.lines.push(`Call ${r.to} with function ${s} that Aurum does not know`);o.flags.push('opaque')}
 if(r.value>0n&&o.kind!=='send'&&o.kind!=='wrap')o.lines.push(`Also sends ${VM.formatEther(r.value)} ETH`);return o}
function check(o){const R=rules(),S=spent(),why=[];if(R.mode==='off')why.push('Your rules turn the agent off.');if(R.mode==='read')why.push('Your rules let the agent read only, not ask for writes.');
 if(o.flags.includes('unlimited'))why.push('Unlimited approvals are never allowed. Ask for the exact amount.');if(o.flags.includes('opaque'))why.push('Aurum cannot read what this call does, so it will not sign it.');
 let e=o.ethv;if(o.token===WETH&&o.kind==='transfer')e+=o.amt;const cE=VM.parseEther(R.eth||'0'),cU=VM.parseUnits(R.usdg||'0',6);
 if(e>0n&&BigInt(S.eth)+e>cE)why.push(`Over your daily ETH limit (${R.eth} ETH; ${VM.formatEther(BigInt(S.eth))} used today).`);
 if(o.token===USDG&&o.kind==='transfer'&&BigInt(S.usdg)+o.amt>cU)why.push(`Over your daily USDG limit (${R.usdg} USDG; ${VM.formatUnits(BigInt(S.usdg),6)} used today).`);
 if(o.flags.includes('unknown'))why.push('Transfers of tokens Aurum cannot value are outside your limits, so they are refused.');return{why,e,u:o.token===USDG&&o.kind==='transfer'?o.amt:0n}}
async function connect(){if(!eth())throw new Error('No browser wallet found. Install a wallet extension, then reload.');const [a]=await eth().request({method:'eth_requestAccounts'});g.acct=VM.getAddress(a);
 const id=await eth().request({method:'eth_chainId'});if(parseInt(id,16)!==CID){try{await eth().request({method:'wallet_switchEthereumChain',params:[{chainId:'0x1237'}]})}catch(e){if(e.code===4902||/unrecognized|not added/i.test(e.message||''))await eth().request({method:'wallet_addEthereumChain',params:[{chainId:'0x1237',chainName:'Robinhood Chain',nativeCurrency:{name:'Ether',symbol:'ETH',decimals:18},rpcUrls:[RPC],blockExplorerUrls:[EXP]}]});else throw e}}}
async function load(s){await chain();g.an=null;g.req=null;g.cf=false;try{g.req=parse(s??g.raw);g.busy=true;say('Simulating on Robinhood Chain…');
  if(!g.acct)await connect();const r=g.req;if(r.from&&low(r.from)!==low(g.acct))throw new Error('This request was made for another wallet than the one connected.');
  const o=decode(r),c=check(o);let sim=null,gas=null,fee=null;
  try{await pc.call({account:g.acct,to:r.to,data:r.data,value:r.value});gas=await pc.estimateGas({account:g.acct,to:r.to,data:r.data,value:r.value});const gp=await pc.getGasPrice();fee=gas*gp;sim='ok'}catch(e){sim=(e.shortMessage||e.message||'failed').split('\n')[0].slice(0,140)}
  if(sim!=='ok')c.why.unshift('The simulation failed: '+sim+'. Nothing is prepared.');g.an={o,c,sim,gas,fee};
  if(c.why.length)hist({k:o.kind,to:r.to,s:'refused',why:c.why.join(' '),note:r.note});say(c.why.length?'Refused. Nothing to sign.':'Simulation passed. Check the details, then sign in your wallet.',c.why.length?'err':'ok')}
 catch(e){say((e.shortMessage||e.message||'Could not read this request.').split('\n')[0].slice(0,200),'err')}finally{g.busy=false;draw()}}
async function sign(){const a=g.an,r=g.req;if(!a||a.c.why.length)return;if(!g.cf){g.cf=true;return say('Press Sign again to open your wallet.','err')}g.cf=false;g.busy=true;say('Waiting for your wallet…');
 try{const h=await eth().request({method:'eth_sendTransaction',params:[{from:g.acct,to:r.to,data:r.data,value:VM.toHex(r.value),gas:VM.toHex(a.gas*12n/10n)}]});
  const S=spent();S.eth=(BigInt(S.eth)+a.c.e).toString();S.usdg=(BigInt(S.usdg)+a.c.u).toString();wr(KD,S);hist({k:a.o.kind,to:r.to,s:'signed',tx:h,note:r.note,what:a.o.lines.join(' / ')});
  g.an=null;g.req=null;g.raw='';say('Sent. Transaction '+sh(h)+'. It is in your History.','ok')}
 catch(e){const m=(e.shortMessage||e.message||'').split('\n')[0];hist({k:a.o.kind,to:r.to,s:/reject|denied/i.test(m)?'declined':'failed',why:m.slice(0,140),note:r.note});say(/reject|denied/i.test(m)?'You declined in your wallet. Nothing was sent.':'The wallet could not send it: '+m.slice(0,140),'err')}finally{g.busy=false;draw()}}
function example(){const j={v:1,chain:CID,to:DEAD,value:'0',data:'0x',note:'Example: send 0 ETH to the burn address. Only the network fee is spent.'};g.raw=btoa(unescape(encodeURIComponent(JSON.stringify(j)))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');draw()}
function drawReq(){const el=document.getElementById('areq');if(!el)return;const a=g.an,r=g.req;
 el.innerHTML=`<div class="bar"><span>Agent requests</span><span>${g.acct?esc(sh(g.acct)):'Wallet not connected'}</span></div>
 <textarea id="agraw" class="mono" style="${IN};height:80px;resize:vertical" placeholder="Paste the request link or code from your agent" spellcheck="false">${esc(g.raw)}</textarea>
 <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" data-a="load" style="flex:1 1 160px" ${g.busy?'disabled':''}>Simulate request</button><button class="btn o" data-a="ex" style="flex:1 1 140px">Example request</button></div>
 ${a?`<div class="rv2" style="gap:8px"><div style="display:block"><span style="${LB};color:var(--gold)">What Aurum reads in it</span><p class="mono" style="${BUB}">${esc(a.o.lines.join('\n'))}\nTo: ${esc(r.to)}</p></div>
  ${r.note?`<div style="display:block"><span style="${LB}">Agent's note (not checked)</span><p class="mono" style="${BUB}">${esc(r.note)}</p></div>`:''}
  <div style="display:block"><span style="${LB}">Simulation on mainnet</span><p class="mono" style="${BUB}">${a.sim==='ok'?'Passed'+(a.fee!=null?' · network fee about '+Number(VM.formatEther(a.fee)).toFixed(8)+' ETH':''):'Failed'}</p></div>
  ${a.c.why.length?`<div style="display:block"><span style="${LB};color:#d9826b">Refused because</span><p class="mono" style="${BUB}">${esc(a.c.why.map(x=>'• '+x).join('\n'))}</p></div>`:`<button class="btn" data-a="sign" ${g.busy?'disabled':''}>${g.cf?'Press again to sign':'Sign in my wallet'}</button>`}</div>`:''}
 ${g.msg?`<p class="swm ${g.kind}">${esc(g.msg)}</p>`:''}
 <p class="swm" style="font-size:15.5px;text-align:left">Your agent never holds your key. It only prepares a request. Aurum reads the request itself, simulates it on Robinhood Chain from your wallet and checks your rules and daily limits. Nothing is prepared if the simulation fails, and nothing is sent until you sign in your own wallet.</p>`;
 const t=el.querySelector('#agraw');t.oninput=()=>{g.raw=t.value};el.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>({load:()=>load(),ex:example,sign})[b.dataset.a]())}
function drawRules(){const el=document.getElementById('arules');if(!el)return;const R=rules(),S=spent();
 const opt=(v,l)=>`<label class="swm" style="${LB};display:flex;gap:8px;align-items:center;cursor:pointer"><input type="radio" name="agm" value="${v}" ${R.mode===v?'checked':''} style="width:16px;height:16px;flex:0 0 16px;margin:0;accent-color:#b08a3e"><span>${l}</span></label>`;
 el.innerHTML=`<div class="bar"><span>What your agent may do</span><span>Kept in this browser</span></div>
 ${opt('off','Off: refuse every agent request')}${opt('read','Read only: refuse every write request')}${opt('writes','Reads and writes: writes come here for you to sign')}
 <label style="${LB}">Daily limit in ETH (WETH counts too)</label><input id="agle" class="mono" style="${IN}" value="${esc(R.eth)}" inputmode="decimal">
 <label style="${LB}">Daily limit in USDG</label><input id="aglu" class="mono" style="${IN}" value="${esc(R.usdg)}" inputmode="decimal">
 <button class="btn" data-a="save">Save rules</button>
 <p class="mono" style="${BUB}">Used today (UTC ${esc(S.day)}): ${esc(VM?VM.formatEther(BigInt(S.eth)):S.eth)} ETH · ${esc(VM?VM.formatUnits(BigInt(S.usdg),6):S.usdg)} USDG\nResets at 00:00 UTC.</p>
 ${g.rmsg?`<p class="swm ${g.rk}">${esc(g.rmsg)}</p>`:''}
 <p class="swm" style="font-size:15.5px;text-align:left">Always on, whatever you choose: exact approvals only, never unlimited; calls Aurum cannot read are refused; transfers of tokens Aurum cannot value are refused; every write is simulated first and signed by you.</p>`;
 el.querySelector('[data-a="save"]').onclick=async()=>{await chain();const m=(el.querySelector('input[name="agm"]:checked')||{}).value||'writes',e=el.querySelector('#agle').value.trim(),u=el.querySelector('#aglu').value.trim();
  try{VM.parseEther(e||'0');VM.parseUnits(u||'0',6);if(!/^\d*\.?\d*$/.test(e)||!/^\d*\.?\d*$/.test(u))throw 0;wr(KR,{mode:m,eth:e||'0',usdg:u||'0'});g.rmsg='Saved.';g.rk='ok'}catch{g.rmsg='Limits must be plain numbers, like 0.01 or 25.';g.rk='err'}drawRules()}}
function csv(a){const q=v=>'"'+String(v??'').replace(/"/g,'""')+'"';return['time_utc,status,kind,to,tx,details,reason,agent_note',...a.map(x=>[utc(x.t),x.s,x.k,x.to,x.tx||'',x.what||'',x.why||'',x.note||''].map(q).join(','))].join('\n')}
function dl(name,type,body){const u=URL.createObjectURL(new Blob([body],{type}));const l=document.createElement('a');l.href=u;l.download=name;document.body.appendChild(l);l.click();l.remove();setTimeout(()=>URL.revokeObjectURL(u),2000)}
function drawHist(){const el=document.getElementById('ahist');if(!el)return;const a=rd(KH,[]).slice().reverse();
 el.innerHTML=`<div class="bar"><span>${a.length} agent request${a.length===1?'':'s'} in this browser</span><span>All times UTC</span></div>
 ${a.length?`<div class="rv2" style="gap:8px;max-height:420px;overflow-y:auto">${a.map(x=>`<div style="display:block;border-top:1px solid #2e2c28;padding-top:8px"><p class="mono" style="${BUB}"><b style="color:${x.s==='signed'?'var(--gold)':'#d9826b'}">${esc(x.s)}</b> · ${esc(x.k)} · ${esc(utc(x.t))}\n${esc(x.what||('to '+x.to))}${x.why?'\n'+esc(x.why):''}</p>${x.tx?`<p class="swm" style="margin:4px 0 0;font-size:12px;text-align:left"><a class="tx" href="${EXP}/tx/${esc(x.tx)}" target="_blank" rel="noopener">Explorer</a></p>`:''}</div>`).join('')}</div>
 <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn o" data-a="json" style="flex:1 1 120px">Export JSON</button><button class="btn o" data-a="csv" style="flex:1 1 120px">Export CSV</button><button class="btn o" data-a="clr" style="flex:1 1 120px">${g.hc?'Press again to clear':'Clear history'}</button></div>`:'<p class="swm">Nothing yet. Requests you sign or that are refused show up here.</p>'}
 <p class="swm" style="font-size:15.5px;text-align:left">Kept only in this browser. Aurum has no copy. Export it before you clear your browser.</p>`;
 el.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>{const k=b.dataset.a,all=rd(KH,[]);if(k==='json')dl('aurum-agent-history.json','application/json',JSON.stringify(all.map(x=>({...x,time_utc:utc(x.t)})),null,2));else if(k==='csv')dl('aurum-agent-history.csv','text/csv',csv(all));else{if(!g.hc){g.hc=true;return drawHist()}g.hc=false;wr(KH,[]);drawHist()}})}
function draw(){drawReq();drawRules();drawHist()}
window.mountAgent=async()=>{if(!document.getElementById('agentbox'))return;g.msg='';draw();await chain();draw();const m=location.hash.match(/req=([A-Za-z0-9_-]+)/);if(m&&!g.req){g.raw=m[1];draw()}};window.mountAgent();
window.addEventListener('hashchange',()=>{const m=location.hash.match(/req=([A-Za-z0-9_-]+)/);if(m&&document.getElementById('areq')){g.req=null;g.an=null;g.raw=m[1];const t=document.querySelector('#agentbox [data-tab="areq"]');if(t)aurTab(t);draw()}});
})()
