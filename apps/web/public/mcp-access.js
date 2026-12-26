'use strict';
(() => {
  const byId=id=>document.getElementById(id), main=document.querySelector('main'), labels=JSON.parse(main.dataset.labels);
  const t=key=>labels[key]||key, form=byId('key-form'), field=name=>form.elements.namedItem(name);
  let account=null, secret=null, timer=null, pages=[], oldest=null, generation=0, busy=false, polling=false;
  const fmt=new Intl.DateTimeFormat(document.documentElement.lang,{dateStyle:'medium',timeStyle:'short'});
  const format=value=>value?fmt.format(new Date(value)):t('Not set');
  const notice=value=>byId('notice').textContent=t(value), error=value=>{byId('error').hidden=!value;byId('error').textContent=t(value);};
  const node=(tag,text)=>{const result=document.createElement(tag);if(text!==undefined)result.textContent=text;return result;};
  const scopeLabels={'vhouse:manage':'Project and community access','vhouse:deploy':'Deployment access','vhouse:inbox':'Private inbox access','vhouse:admin':'Administrator access'};
  function hideReveal(){byId('one-time-mcp-key').value='';byId('revealed').hidden=true;byId('reveal').textContent=t('Reveal key');}
  function clearReceipt(reason=''){
    const hadSecret=!!secret;secret=null;clearInterval(timer);timer=null;hideReveal();byId('receipt').hidden=true;byId('receipt-status').textContent='';setBusy(busy);
    if(reason&&hadSecret)notice(reason);
  }
  function setBusy(value){
    busy=value;for(const control of form.elements)control.disabled=busy||!!secret||(control.name==='allowAdmin'&&!account?.canUseAdminMcp);
    byId('refresh').disabled=busy;byId('newer').disabled=busy;byId('older').disabled=busy;
  }
  async function api(path,options={}){
    const r=await fetch('/api'+path,{...options,cache:'no-store',headers:{...(options.body?{'Content-Type':'application/json'}:{}),...options.headers}});
    if(!r.ok){const e=new Error('API request failed');e.status=r.status;throw e;}
    return r.status===204?null:r.json();
  }
  function syncAccount(next){
    if(next?.id!==account?.id){
      clearReceipt('The key receipt was cleared to protect your credentials. Revoke the unused key if you did not save it.');form.reset();pages=[];oldest=null;generation++;
      byId('connections').replaceChildren();byId('keys').replaceChildren();byId('newer').hidden=true;byId('older').hidden=true;
    }
    account=next;
    byId('signed-in').hidden=!account;byId('signed-out').hidden=!!account;
    byId('account').textContent=account?account.name+' (@'+account.handle+')':'';
    byId('admin-option').hidden=!account?.canUseAdminMcp;
    if(!account?.canUseAdminMcp)field('allowAdmin').checked=false;
    setBusy(busy);
  }
  async function getAccount(){
    const controller=new AbortController(), timeout=setTimeout(()=>controller.abort(),5000);
    try{return await api('/agent/access/account',{signal:controller.signal});}
    catch(e){if(e.status===401)return null;throw e;}
    finally{clearTimeout(timeout);}
  }
  async function verifyAccount(expected){
    if(account?.id!==expected)return false;
    try{
      const current=await getAccount();
      if(account?.id!==expected)return false;
      if(current?.id!==expected){syncAccount(current);void reload();notice('Your session changed. Review the current account before creating a key.');return false;}
      syncAccount(current);return true;
    }catch{if(account?.id===expected)clearReceipt('The key receipt was cleared to protect your credentials. Revoke the unused key if you did not save it.');return false;}
  }
  function scopes(value){
    const list=node('ul');list.className='scopes';
    for(const scope of value){const row=node('li',t(scopeLabels[scope]||scope)+' '),code=node('code',scope);code.dir='ltr';row.append(code);list.append(row);}
    if(!value.length)list.append(node('li',t('No MCP scopes granted')));
    return list;
  }
  function renderRecords(target,records,kind){
    const list=byId(target);list.replaceChildren();
    if(!records.length){list.append(node('li',t(kind==='connections'?'No OAuth connections yet':'No API keys yet')));return;}
    for(const record of records){
      const row=node('li'),body=node('div'),name=node('strong'),bdi=node('bdi',record.name);name.append(bdi);body.append(name);
      if(kind==='api-keys'){const prefix=node('code',' '+record.prefix);prefix.dir='ltr';body.append(prefix);}
      body.append(scopes(record.scopes));const active=!record.revokedAt&&(!record.expiresAt||Date.parse(record.expiresAt)>Date.now());
      if(kind==='connections')body.append(node('p',t('Connection expiry')+': '+format(record.expiresAt)));
      else body.append(node('p',t('Key status')+': '+t(record.revokedAt?'Revoked':active?'Active':'Expired')+' · '+t('Expires')+': '+format(record.expiresAt)),node('p',t('Last used')+': '+(record.lastUsedAt?format(record.lastUsedAt):t('Never'))));
      if(record.scopes.includes('vhouse:admin')&&!account.canUseAdminMcp)body.append(node('p',t('Administrator grant is inactive because your current role does not permit it.')));
      row.append(body);
      if(active){const button=node('button',t(kind==='connections'?'Disconnect':'Revoke API key'));button.type='button';const expected=account.id;button.addEventListener('click',()=>revoke(kind,record.id,expected));row.append(button);}
      list.append(row);
    }
  }
  async function reload(){
    const ticket=++generation;let fresh=ticket;error('');
    try{
      const current=await getAccount();if(ticket!==generation)return;
      syncAccount(current);fresh=generation;
      if(!account){notice('');return;}
      const cursor=pages.at(-1), bound={headers:{'x-vhouse-expected-user':account.id}}, [connections,keys]=await Promise.all([api('/agent/connections',bound),api('/agent/api-keys'+(cursor?'?after='+encodeURIComponent(cursor):''),bound)]);
      // Check account again before rendering records fetched with the current session.
      const verified=await getAccount();if(fresh!==generation)return;
      if(verified?.id!==current.id){syncAccount(verified);void reload();notice('Your session changed. Review the current account before creating a key.');return;}
      renderRecords('connections',connections,'connections');renderRecords('keys',keys,'api-keys');
      oldest=keys.length===100?keys.at(-1).id:null;byId('newer').hidden=!pages.length;byId('older').hidden=!oldest;notice('');
    }catch{if(fresh===generation)error('Please try again.');}
  }
  async function revoke(kind,id,expected){
    if(busy||!confirm(t(kind==='connections'?'Disconnect this OAuth client? Its access and refresh tokens will stop working.':'Revoke this API key? It will stop working immediately.')))return;
    if(!await verifyAccount(expected))return;
    setBusy(true);error('');
    try{await api('/agent/'+kind+'/'+encodeURIComponent(id),{method:'DELETE',headers:{'x-vhouse-expected-user':expected}});await reload();notice('Access revoked');}catch{error('Please try again.');}finally{setBusy(false);}
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(busy||secret||!account)return;
    const expected=account.id, payload={expectedUserId:expected,name:field('name').value.trim(),allowDeployments:field('allowDeployments').checked,allowInbox:field('allowInbox').checked,allowAdmin:!!account.canUseAdminMcp&&field('allowAdmin').checked};
    if(!payload.name)return;setBusy(true);error('');
    try{
      const key=await api('/agent/api-keys/browser',{method:'POST',body:JSON.stringify(payload)});
      form.reset();pages=[];
      if(document.visibilityState!=='visible'||!await verifyAccount(expected)||document.visibilityState!=='visible'){notice('The key receipt was cleared to protect your credentials. Revoke the unused key if you did not save it.');return;}
      secret={token:key.token,accountId:expected};byId('receipt').hidden=false;hideReveal();byId('reveal').focus();
      timer=setInterval(async()=>{if(!secret||polling)return;polling=true;try{await verifyAccount(secret.accountId);}finally{polling=false;}},2500);
      await reload();
    }catch(e){if(e.status===409||e.status===401){await reload();notice('Your session changed. Review the current account before creating a key.');}else error('Please try again.');}
    finally{setBusy(false);}
  });
  async function receiptToken(){
    const current=secret;
    if(!current||document.visibilityState!=='visible'||!await verifyAccount(current.accountId)||secret!==current||document.visibilityState!=='visible')return null;
    return current.token;
  }
  byId('reveal').addEventListener('click',async()=>{
    if(!byId('revealed').hidden){hideReveal();return;}
    const token=await receiptToken();if(!token)return;
    byId('one-time-mcp-key').value=token;byId('revealed').hidden=false;byId('reveal').textContent=t('Hide key');byId('one-time-mcp-key').focus();byId('one-time-mcp-key').select();
  });
  byId('copy').addEventListener('click',async()=>{
    const token=await receiptToken();if(!token)return;
    try{await navigator.clipboard.writeText(token);byId('receipt-status').textContent=t('Key copied.');}
    catch{hideReveal();byId('receipt-status').textContent=t('Copy is unavailable. Select and copy the key manually.');}
  });
  byId('dismiss').addEventListener('click',()=>clearReceipt());
  byId('refresh').addEventListener('click',()=>void reload());
  byId('newer').addEventListener('click',()=>{pages.pop();void reload();});
  byId('older').addEventListener('click',()=>{if(oldest){pages.push(oldest);void reload();}});
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState!=='visible')clearReceipt('The key receipt was cleared to protect your credentials. Revoke the unused key if you did not save it.');else void reload();});
  window.addEventListener('pagehide',()=>clearReceipt());
  window.addEventListener('pageshow',event=>{if(event.persisted){clearReceipt();void reload();}});
  window.addEventListener('focus',()=>{if(secret)void verifyAccount(secret.accountId);else void reload();});
  // Clear immediately if another first-party auth flow emits a session update; visible
  // receipts also poll and every reveal/copy independently rechecks current identity.
  window.addEventListener('storage',()=>{if(secret)void verifyAccount(secret.accountId);});
  void reload();
})();
