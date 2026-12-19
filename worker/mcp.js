// Aurum · One MCP endpoint (POST /mcp, JSON-RPC 2.0 over HTTP).
// This code runs inside the aurum-api Cloudflare Worker. It needs a KV binding named KEYS (key hashes and daily counters).
// No secret is used by this part. Prepare tools only build a link to useaurum.dev/agent; they never sign or send anything.
const PER_KEY=100;
const CORS={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET,POST,DELETE,OPTIONS','Access-Control-Allow-Headers':'Authorization,Content-Type,Mcp-Protocol-Version,Mcp-Session-Id','Access-Control-Max-Age':'86400'};
const json=(o,s=200,h={})=>new Response(JSON.stringify(o),{status:s,headers:{'Content-Type':'application/json','Cache-Control':'no-store',...CORS,...h}});
const err=(s,m)=>json({error:{message:m}},s);
const day=()=>new Date().toISOString().slice(0,10);
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const sha=async t=>hex(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)));
async function count(env,k){return +(await env.KEYS.get(k))||0}
async function bump(env,k,n){await env.KEYS.put(k,String(n+1),{expirationTtl:172800})}
async function auth(req,env){const m=(req.headers.get('Authorization')||'').match(/^Bearer (ak_[0-9a-f]{40})$/);if(!m)return null;const h=await sha(m[1]);return (await env.KEYS.get('k:'+h))?h:null}

/* ---------- MCP (JSON-RPC over HTTP) · Robinhood Chain reads + request links you sign yourself ---------- */
const RPC='https://rpc.mainnet.chain.robinhood.com',EXP='https://robinhoodchain.blockscout.com',CID=4663,SITE='https://useaurum.dev';
const WETH='0x0bd7d308f8e1639fab988df18a8011f41eacad73',USDG='0x5fc5360d0400a0fd4f2af552add042d716f1d168',DEAD='0x000000000000000000000000000000000000dead',ZERO='0x0000000000000000000000000000000000000000';
const V3F='0x1f7d7550b1b028f7571e69a784071f0205fd2efa',V4PM='0x8366a39cc670b4001a1121b8f6a443a643e40951';
const T_V3='0x783cca1c0412dd0d695e784568c96da2e9c22ff989357a2e8b1d9b2b4e6b7118',T_V4='0xdd466e674ea557f56295e2d0218a125ea4b4f0f6f3307b95f85e6110838d6438';
const IMPL='0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc';
const isA=a=>/^0x[0-9a-fA-F]{40}$/.test(String(a||''));
const pad=a=>String(a).toLowerCase().replace(/^0x/,'').padStart(64,'0');
async function rpc(calls){const body=calls.map((c,i)=>({jsonrpc:'2.0',id:i,method:c[0],params:c[1]}));const r=await fetch(RPC,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});if(!r.ok)throw new Error('The chain did not answer. Try again.');const j=await r.json();const o=[];for(const x of j)o[x.id]=x.error?null:x.result;return o}
const call=(to,data)=>['eth_call',[{to,data},'latest']];
function str(h){if(!h||h==='0x')return null;h=h.slice(2);try{if(h.length>=192){const n=parseInt(h.slice(64,128),16);const b=h.slice(128,128+n*2);return decodeURIComponent(b.replace(/../g,'%$&'))}return decodeURIComponent(h.replace(/(00)+$/,'').replace(/../g,'%$&'))||null}catch{return null}}
const num=h=>h&&h!=='0x'?BigInt(h.slice(0,66)):null;
function fmt(v,d){if(v==null)return null;const s=v.toString().padStart(d+1,'0'),i=s.slice(0,s.length-d),f=s.slice(s.length-d).replace(/0+$/,'');return f?i+'.'+f:i}
function units(x,d){x=String(x??'').trim();if(!/^\d+(\.\d+)?$/.test(x))throw new Error('Amount must be a plain positive number like 1.5');const [i,f='']=x.split('.');if(f.length>d)throw new Error(`Too many decimals (max ${d}).`);const v=BigInt(i+f.padEnd(d,'0'));if(v<=0n)throw new Error('Amount must be more than 0.');return v}
const feeL=f=>f===8388608?'dynamic fee':(f/10000)+'%'+(f>100000?' (very high)':'');
function link(o){const s=JSON.stringify({v:1,chain:CID,...o});const b=btoa(unescape(encodeURIComponent(s))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');return SITE+'/agent#req='+b}
function tok(t){const x=String(t||'').trim();if(/^usdg$/i.test(x)||x.toLowerCase()===USDG)return{a:USDG,s:'USDG',d:6};if(/^weth$/i.test(x)||x.toLowerCase()===WETH)return{a:WETH,s:'WETH',d:18};throw new Error('Only USDG and WETH can be prepared. Aurum refuses tokens it cannot value.')}
const NOTE={type:'string',description:'Short reason shown to the person before they sign (max 280 chars).'};
const TOOLS=[
 {name:'radar',description:'List the newest Uniswap v3 and v4 pools created on Robinhood Chain in the last few hours: pair, fee, version and block. Read only.',inputSchema:{type:'object',properties:{hours:{type:'number',description:'How far back to look, 1 to 12. Default 4.'}}},annotations:{readOnlyHint:true}},
 {name:'clip',description:'Check a token on Robinhood Chain: name, symbol, supply, owner (renounced or not), upgradeable proxy, burned share and its WETH/USDG v3 pools. Read only.',inputSchema:{type:'object',properties:{token:{type:'string',description:'Token contract address (0x…).'}},required:['token']},annotations:{readOnlyHint:true}},
 {name:'prepare_send_eth',description:'Prepare a plain ETH send on Robinhood Chain. Returns an Aurum link. Nothing is sent: the person opens the link, Aurum simulates it, checks their rules and daily limits, and they sign in their own wallet.',inputSchema:{type:'object',properties:{to:{type:'string'},amount_eth:{type:'string',description:'Amount in ETH, e.g. "0.001".'},note:NOTE},required:['to','amount_eth']}},
 {name:'prepare_token_transfer',description:'Prepare a USDG or WETH transfer. Returns an Aurum link the person simulates and signs themselves.',inputSchema:{type:'object',properties:{token:{type:'string',enum:['USDG','WETH']},to:{type:'string'},amount:{type:'string',description:'Amount in whole tokens, e.g. "5" or "0.01".'},note:NOTE},required:['token','to','amount']}},
 {name:'prepare_approve',description:'Prepare an exact USDG or WETH approval for a spender. Unlimited approvals are never prepared. Returns an Aurum link the person simulates and signs themselves.',inputSchema:{type:'object',properties:{token:{type:'string',enum:['USDG','WETH']},spender:{type:'string'},amount:{type:'string',description:'Exact amount in whole tokens.'},note:NOTE},required:['token','spender','amount']}},
 {name:'prepare_wrap',description:'Prepare wrapping ETH into WETH, or unwrapping WETH back to ETH. Returns an Aurum link the person simulates and signs themselves.',inputSchema:{type:'object',properties:{direction:{type:'string',enum:['wrap','unwrap']},amount_eth:{type:'string'},note:NOTE},required:['direction','amount_eth']}}];
const note=a=>String(a.note||'').slice(0,280);
const signMsg='Nothing was sent. Open the link, check what Aurum shows, and sign in your own wallet only if it is right. Aurum refuses it if the simulation fails or it breaks your rules.';
async function runTool(n,a){a=a||{};
 if(n==='radar'){const h=Math.min(12,Math.max(1,Number(a.hours)||4));const [bn]=await rpc([['eth_blockNumber',[]]]);const top=parseInt(bn,16),from=Math.max(0,top-Math.round(h*3600*9));
  const [l3,l4]=await rpc([['eth_getLogs',[{address:V3F,topics:[T_V3],fromBlock:'0x'+from.toString(16),toBlock:bn}]],['eth_getLogs',[{address:V4PM,topics:[T_V4],fromBlock:'0x'+from.toString(16),toBlock:bn}]]]);
  const rows=[];for(const l of l3||[])rows.push({v:'v3',b:parseInt(l.blockNumber,16),t0:'0x'+l.topics[1].slice(26),t1:'0x'+l.topics[2].slice(26),fee:parseInt(l.topics[3],16),pool:'0x'+l.data.slice(90,130),tx:l.transactionHash});
  for(const l of l4||[])rows.push({v:'v4',b:parseInt(l.blockNumber,16),t0:'0x'+l.topics[2].slice(26),t1:'0x'+l.topics[3].slice(26),fee:parseInt(l.data.slice(2,66),16),hook:'0x'+l.data.slice(154,194),id:l.topics[1],tx:l.transactionHash});
  rows.sort((x,y)=>y.b-x.b);const top20=rows.slice(0,20);const ads=[...new Set(top20.flatMap(r=>[r.t0,r.t1]).filter(x=>x!==ZERO))];
  const sy=await rpc(ads.map(x=>call(x,'0x95d89b41')));const S={[ZERO]:'ETH'};ads.forEach((x,i)=>S[x]=str(sy[i])||x.slice(0,8));
  return{chain:'Robinhood Chain',looked_back_hours:h,pools_found:rows.length,newest:top20.map(r=>{const base=[WETH,USDG,ZERO].includes(r.t0)?r.t0:r.t1,nw=base===r.t0?r.t1:r.t0;return{pair:`${S[nw]} / ${S[base]}`,new_token:nw,version:r.v,fee:feeL(r.fee),hook:r.v==='v4'&&r.hook!==ZERO?r.hook:undefined,about_minutes_ago:Math.round((top-r.b)/9/60),tx:EXP+'/tx/'+r.tx}}),note:'Times are estimated from block numbers. New pools are often risky: check each with clip first.'}}
 if(n==='clip'){if(!isA(a.token))throw new Error('Give a token contract address (0x… 40 hex).');const t=a.token.toLowerCase();
  const fees=[100,500,3000,10000],pairs=[];for(const b of [WETH,USDG])for(const f of fees)pairs.push([b,f]);
  const r=await rpc([['eth_getCode',[t,'latest']],call(t,'0x06fdde03'),call(t,'0x95d89b41'),call(t,'0x313ce567'),call(t,'0x18160ddd'),call(t,'0x8da5cb5b'),call(t,'0x70a08231'+pad(DEAD)),call(t,'0x70a08231'+pad(ZERO)),['eth_getStorageAt',[t,IMPL,'latest']],...pairs.map(([b,f])=>call(V3F,'0x1698ee82'+pad(t)+pad(b)+pad(f.toString(16))))]);
  if(!r[0]||r[0]==='0x')throw new Error('There is no contract at that address on Robinhood Chain.');
  const d=num(r[3]),sup=num(r[4]);if(d==null||sup==null)throw new Error('This contract does not look like a token.');const dec=Number(d);
  const own=r[5]&&r[5]!=='0x'?'0x'+r[5].slice(26):null,burn=(num(r[6])||0n)+(num(r[7])||0n),impl=r[8]&&BigInt(r[8])!==0n?'0x'+r[8].slice(26):null;
  const pools=[];pairs.forEach(([b,f],i)=>{const v=r[9+i];if(v&&BigInt(v)!==0n)pools.push({pair:b===WETH?'WETH':'USDG',fee:feeL(f),pool:'0x'+v.slice(26)})});
  const flags=[];if(own&&own!==ZERO)flags.push('Has an owner that may change things.');if(impl)flags.push('Upgradeable: the code can be replaced.');if(!pools.length)flags.push('No WETH or USDG v3 pool found (v4 pools are not checked here).');
  return{token:t,name:str(r[1]),symbol:str(r[2]),decimals:dec,total_supply:fmt(sup,dec),owner:own?(own===ZERO?'renounced':own):'no owner function',upgradeable:impl?{implementation:impl}:false,burned_share_pct:sup>0n?Number(burn*10000n/sup)/100:0,v3_pools:pools,notes:flags,more:`${SITE}/market (Bubbles and Locker for holders and liquidity)`,explorer:EXP+'/token/'+t}}
 if(n==='prepare_send_eth'){if(!isA(a.to))throw new Error('"to" must be an address.');const v=units(a.amount_eth,18);return{link:link({to:a.to,value:v.toString(),data:'0x',note:note(a)}),summary:`Send ${fmt(v,18)} ETH to ${a.to}`,what_happens:signMsg}}
 if(n==='prepare_token_transfer'){const k=tok(a.token);if(!isA(a.to))throw new Error('"to" must be an address.');const v=units(a.amount,k.d);return{link:link({to:k.a,value:'0',data:'0xa9059cbb'+pad(a.to)+pad(v.toString(16)),note:note(a)}),summary:`Send ${fmt(v,k.d)} ${k.s} to ${a.to}`,what_happens:signMsg}}
 if(n==='prepare_approve'){const k=tok(a.token);if(!isA(a.spender))throw new Error('"spender" must be an address.');const v=units(a.amount,k.d);if(v>=2n**255n)throw new Error('Unlimited approvals are never prepared.');return{link:link({to:k.a,value:'0',data:'0x095ea7b3'+pad(a.spender)+pad(v.toString(16)),note:note(a)}),summary:`Allow ${a.spender} to spend exactly ${fmt(v,k.d)} ${k.s}`,what_happens:signMsg}}
 if(n==='prepare_wrap'){const v=units(a.amount_eth,18);const w=a.direction==='unwrap';return{link:link(w?{to:WETH,value:'0',data:'0x2e1a7d4d'+pad(v.toString(16)),note:note(a)}:{to:WETH,value:v.toString(),data:'0xd0e30db0',note:note(a)}),summary:(w?'Unwrap ':'Wrap ')+fmt(v,18)+(w?' WETH into ETH':' ETH into WETH'),what_happens:signMsg}}
 throw new Error('Unknown tool.')}
const rpcOk=(id,result)=>json({jsonrpc:'2.0',id,result}),rpcErr=(id,code,message,s=200)=>json({jsonrpc:'2.0',id:id??null,error:{code,message}},s);
async function mcp(req,env){if(req.method!=='POST')return new Response('Use POST with JSON-RPC.',{status:405,headers:{Allow:'POST',...CORS}});
 const h=await auth(req,env);if(!h)return rpcErr(null,-32001,'Add header Authorization: Bearer <your Aurum key>. Get a free key at useaurum.dev/ai, Developer tab.',401);
 const m=await req.json().catch(()=>null);if(!m||Array.isArray(m)||m.jsonrpc!=='2.0'||typeof m.method!=='string')return rpcErr(null,-32600,'Send one JSON-RPC 2.0 request.',400);
 if(m.id===undefined)return new Response(null,{status:202,headers:CORS});
 const P=m.params||{};
 if(m.method==='initialize'){const pv=['2025-06-18','2025-03-26','2024-11-05'].includes(P.protocolVersion)?P.protocolVersion:'2025-06-18';return rpcOk(m.id,{protocolVersion:pv,capabilities:{tools:{listChanged:false}},serverInfo:{name:'aurum',title:'Aurum',version:'1.0.0'},instructions:'Aurum on Robinhood Chain. Read tools check tokens and new pools. Prepare tools only return a link: the person simulates and signs every write in their own wallet. Never claim a transaction was sent.'})}
 if(m.method==='ping')return rpcOk(m.id,{});
 if(m.method==='tools/list')return rpcOk(m.id,{tools:TOOLS});
 if(m.method==='tools/call'){const uk='u:'+h+':'+day(),un=await count(env,uk);if(un>=PER_KEY)return rpcOk(m.id,{content:[{type:'text',text:'Daily limit for this key reached. It resets at 00:00 UTC.'}],isError:true});await bump(env,uk,un);
  if(!TOOLS.some(t=>t.name===P.name))return rpcErr(m.id,-32602,'Unknown tool: '+String(P.name).slice(0,40));
  try{const r=await runTool(P.name,P.arguments);return rpcOk(m.id,{content:[{type:'text',text:JSON.stringify(r,null,2)}],structuredContent:r,isError:false})}catch(e){return rpcOk(m.id,{content:[{type:'text',text:String(e.message||e)}],isError:true})}}
 return rpcErr(m.id,-32601,'Method not found: '+m.method.slice(0,40))}

export default{async fetch(req,env){const u=new URL(req.url);if(req.method==='OPTIONS')return new Response(null,{status:204,headers:CORS});
 try{if(u.pathname==='/mcp')return await mcp(req,env);return err(404,'Not found.')}catch(e){return err(500,'Something went wrong.')}}};
