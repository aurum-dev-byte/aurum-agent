// Aurum · Agent drawer: MCP tab (server URL, config and connection test).
(()=>{
const URLM='https://aurum-api.useaurum.workers.dev/mcp';
const IN="width:100%;height:50px;background:#0a0a09;border:1px solid #2e2c28;border-radius:12px;padding:10px 14px;color:var(--ink);font:18px 'IBM Plex Mono',monospace;box-sizing:border-box";
const LB='font-size:16px;text-transform:none;letter-spacing:0;display:block;text-align:left';
const PRE='white-space:pre;overflow-x:auto;margin:0;font:12px/1.5 "IBM Plex Mono",monospace;text-align:left;background:#0a0a09;border:1px solid #2e2c28;border-radius:12px;padding:10px 12px;max-width:100%;box-sizing:border-box';
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const CFG=`{
  "mcpServers": {
    "aurum": {
      "type": "http",
      "url": "${URLM}",
      "headers": { "Authorization": "Bearer YOUR_AURUM_KEY" }
    }
  }
}`;
const TL=[['radar','Newest v3 and v4 pools on the chain'],['clip','Check any token: owner, proxy, burned share, pools'],['prepare_send_eth','Link for an ETH send'],['prepare_token_transfer','Link for a USDG or WETH send'],['prepare_approve','Link for an exact approval, never unlimited'],['prepare_wrap','Link to wrap or unwrap ETH']];
const s={msg:'',kind:'',busy:false,cp:''};
async function rq(key,body){const r=await fetch(URLM,{method:'POST',headers:{'Authorization':'Bearer '+key,'Content-Type':'application/json','Accept':'application/json, text/event-stream'},body:JSON.stringify(body)});const j=await r.json().catch(()=>null);if(!j)throw new Error('No answer from the MCP server. Try again.');if(j.error)throw new Error(j.error.message);return j.result}
async function test(){const el=document.getElementById('amcpk'),key=(el&&el.value||'').trim();if(!/^ak_[0-9a-f]{40}$/.test(key)){s.msg='Paste your Aurum key. It starts with ak_. Get one free in AI → Developer.';s.kind='err';return draw()}
 s.busy=true;s.msg='Connecting…';s.kind='';draw();
 try{const i=await rq(key,{jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-06-18',capabilities:{},clientInfo:{name:'aurum-site-test',version:'1'}}});const t=await rq(key,{jsonrpc:'2.0',id:2,method:'tools/list'});
  s.msg=`Connected to ${i.serverInfo.title||i.serverInfo.name}. ${t.tools.length} tools ready: ${t.tools.map(x=>x.name).join(', ')}. This test does not use your daily calls.`;s.kind='ok'}catch(e){s.msg=e.message||'Could not connect.';s.kind='err'}
 s.busy=false;if(el)el.value='';draw()}
async function cp(t,w){try{await navigator.clipboard.writeText(t);s.cp=w}catch{s.cp='x'}draw();setTimeout(()=>{s.cp='';draw()},1600)}
function draw(){const el=document.getElementById('amcp');if(!el)return;
 el.innerHTML=`<div class="bar"><span>One MCP entry for your agent</span><span>Free key · 100 calls a day</span></div>
 <label style="${LB}">Server URL</label>
 <div style="display:flex;gap:8px;flex-wrap:wrap"><input class="mono" style="${IN};flex:1 1 220px;min-width:0" value="${URLM}" readonly><button class="btn o" data-a="cu" style="flex:0 0 auto">${s.cp==='u'?'Copied':s.cp==='x'?'Copy failed':'Copy'}</button></div>
 <label style="${LB}">Add this to your agent's MCP config. Put your own key where it says YOUR_AURUM_KEY.</label>
 <pre style="${PRE}">${esc(CFG)}</pre>
 <button class="btn o" data-a="cc">${s.cp==='c'?'Copied':'Copy config'}</button>
 <label style="${LB}">Tools your agent gets</label>
 <p class="mono" style="white-space:pre-wrap;word-break:break-word;margin:0;font:17px/1.55 'IBM Plex Mono',monospace;text-align:left">${TL.map(x=>'• '+x[0]+': '+x[1]).join('\n')}</p>
 <label style="${LB}">Test the connection with your key (not stored)</label>
 <div style="display:flex;gap:8px;flex-wrap:wrap"><input id="amcpk" type="password" class="mono" style="${IN};flex:1 1 220px;min-width:0" placeholder="ak_…" autocomplete="off" spellcheck="false"><button class="btn" data-a="t" style="flex:0 0 auto" ${s.busy?'disabled':''}>Test</button></div>
 ${s.msg?`<p class="swm ${s.kind}">${esc(s.msg)}</p>`:''}
 <p class="swm" style="font-size:15.5px;text-align:left">No key yet? Get one free on the <a class="tx" href="/ai">AI page</a>, Developer tab. Your agent can read the chain, but it can never send anything. Prepare tools only return a link to this page. You open it, Aurum simulates it and checks your rules and daily limits, and you sign in your own wallet.</p>`;
 el.querySelectorAll('[data-a]').forEach(b=>b.onclick=()=>({cu:()=>cp(URLM,'u'),cc:()=>cp(CFG,'c'),t:test})[b.dataset.a]())}
window.mountMcp=()=>{if(document.getElementById('amcp'))draw()};window.mountMcp();
})()
