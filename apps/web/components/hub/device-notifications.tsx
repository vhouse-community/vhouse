"use client";
import { useEffect, useRef, useState } from 'react';
import { api, ApiError } from '../../lib/api';
import type { Locale } from '../../lib/locale';
import { browserEndpointHash, browserSubscriptionFingerprint, browserPushSupport, clearLocalNoticeVisuals, pushApplicationKey, type DevicePushSupport } from '../../lib/device-notifications';
import { useLocale, useTranslator } from '../ui/locale-provider';
import { Status } from '../feature/shared';
import s from './hub.module.css';

type DeviceStatus = { configured:boolean; publicKey:string|null; binding:string; locale:Locale|null; includePublications:boolean;
  device:{active:boolean;endpointHash:string;subscriptionFingerprint:string|null;revision:string;until:string}|null };
type BrowserStatus = { support:DevicePushSupport; registration?:ServiceWorkerRegistration; subscription?:PushSubscription|null;
  endpointHash?:string; subscriptionFingerprint?:string; permission?:NotificationPermission };
const path='/hub/notification-push';
const changed='vhouse:notification-device-changed';

async function inspectBrowser():Promise<BrowserStatus> {
  const support=browserPushSupport();
  if(support!=='ready')return {support};
  let timer:ReturnType<typeof setTimeout>|undefined;
  try {
    const registration=await Promise.race([
      navigator.serviceWorker.ready,
      new Promise<undefined>(resolve=>{timer=setTimeout(()=>resolve(undefined),5000);}),
    ]);
    if(!registration)return {support,permission:Notification.permission};
    const subscription=await registration.pushManager.getSubscription();
    return {support,registration,subscription,permission:Notification.permission,
      endpointHash:subscription?await browserEndpointHash(subscription.endpoint):undefined,
      subscriptionFingerprint:subscription?await browserSubscriptionFingerprint(subscription):undefined};
  }catch{return {support,permission:Notification.permission};}
  finally{if(timer)clearTimeout(timer);}
}

function changedDevice() {
  window.dispatchEvent(new Event(changed));
  window.dispatchEvent(new Event('vhouse:notifications-changed'));
}

export function DeviceNotifications({accountId,refresh}:{accountId:string;refresh:number}) {
  const t=useTranslator(),locale=useLocale();
  const [revision,setRevision]=useState(0),[state,setState]=useState<{server:DeviceStatus;browser:BrowserStatus}>();
  const [busy,setBusy]=useState(false),[loading,setLoading]=useState(true),[message,setMessage]=useState(''),[error,setError]=useState(''),[loadError,setLoadError]=useState('');
  const action=useRef(false);
  const reload=()=>setRevision(value=>value+1);
  useEffect(()=>{
    const recheck=()=>setRevision(value=>value+1);
    window.addEventListener(changed,recheck);
    window.addEventListener('online',recheck);
    return ()=>{window.removeEventListener(changed,recheck);window.removeEventListener('online',recheck);};
  },[]);
  useEffect(()=>{
    const controller=new AbortController();
    setLoading(true);setLoadError('');
    const readStatus=()=>api<DeviceStatus>(path+'?accountId='+encodeURIComponent(accountId),{signal:controller.signal});
    void (async()=>{
      try{
        let server=await readStatus();
        const browser=server.configured||server.device?await inspectBrowser():{support:browserPushSupport()};
        if(controller.signal.aborted)return;
        // A confirmed local revocation/absence may leave an old registration
        // on the server. Compare its endpoint and session, never a stale tab's
        // new account or a rotated device. Do not infer from unsupported APIs.
        if(server.device&&browser.registration&&browser.subscription!==undefined&&
          (browser.permission==='denied'||browser.subscription===null)){
          await api(path+'/subscription',{method:'DELETE',body:JSON.stringify({binding:server.binding,endpointHash:server.device.endpointHash,revision:server.device.revision}),signal:controller.signal});
          server=await readStatus();
          window.dispatchEvent(new Event('vhouse:notifications-changed'));
        }
        if(!controller.signal.aborted)setState({server,browser});
      }catch(e){if(!controller.signal.aborted)setLoadError(e instanceof ApiError?e.message:t('Could not check device notifications. Try again.'));}
      finally{if(!controller.signal.aborted)setLoading(false);}
    })();
    return ()=>controller.abort();
  },[accountId,refresh,revision,t]);

  async function run(operation:()=>Promise<void>){
    if(action.current)return;
    action.current=true;setBusy(true);setMessage('');setError('');
    try{await operation();}
    catch(e){setError(e instanceof ApiError?e.message:typeof Notification!=='undefined'&&Notification.permission==='denied'
      ?t('Notifications are blocked in your browser or system settings.')
      :t('Could not change device notifications. Try again.'));}
    finally{action.current=false;setBusy(false);changedDevice();}
  }

  if(!state)return loadError?<section className={s.card}><h2>{t('Device notifications')}</h2>
    <Status error>{loadError}</Status><button type="button" className="button" onClick={reload}>{t('Try again')}</button></section>:null;
  const {server,browser}=state;
  const controlsDisabled=busy||loading||!!loadError;
  if(!server.configured&&!server.device)return null; // Do not advertise an unprovisioned feature.

  const active=Boolean(server.device?.active&&browser.subscription&&browser.endpointHash===server.device.endpointHash&&browser.subscriptionFingerprint===server.device.subscriptionFingerprint&&browser.permission==='granted');
  const language=({en:'English',fa:'فارسی',ru:'Русский'})[server.locale??locale];

  async function removeBrowserSubscription(){
    if(!browser.subscription)return;
    try{
      if(!await browser.subscription.unsubscribe()&&await browser.registration?.pushManager.getSubscription())throw new Error('Unsubscribe failed');
    }catch{setError(t('Device delivery is off. Remove the old browser subscription in settings or try reconnecting.'));}

  }

  async function disable(){
    await api(path+'/subscription',{method:'DELETE',body:JSON.stringify({binding:server.binding})});
    await clearLocalNoticeVisuals(browser.registration);
    setMessage(t('Device delivery is off.'));
    await removeBrowserSubscription();
  }

  async function enable(){
    if(!browser.registration||!server.publicKey)return;
    if(browser.subscription){
      // Treat a previously unbound browser endpoint as stale, not consent
      // to transfer it. Removal can consume browser user activation; ask for
      // one fresh tap before subscribing rather than silently prompting.
      if(server.device)await api(path+'/subscription',{method:'DELETE',body:JSON.stringify({binding:server.binding})});
      await clearLocalNoticeVisuals(browser.registration);
      if(!await browser.subscription.unsubscribe()&&await browser.registration.pushManager.getSubscription()){
        setError(t('Device delivery is off. Remove the old browser subscription in settings or try reconnecting.'));return;
      }
      setMessage(t('Old device connection removed. Select Enable notifications again.'));
      return;
    }
    // No permission prompt on mount. Subscribe directly from this explicit
    // click using an already active worker and public key (iOS user gesture).
    const subscription=await browser.registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:pushApplicationKey(server.publicKey)});
    await api(path+'/subscription',{method:'PUT',body:JSON.stringify({binding:server.binding,publicKey:server.publicKey,
      subscription:subscription.toJSON(),locale:server.locale??locale})});
    setMessage(t('Device notifications enabled.'));
  }

  return <section className={s.card}>
    <h2>{t('Device notifications')}</h2>
    <p>{t('Get useful replies, project discussions, followers and message alerts on this device. Private content stays in your V-House inbox.')}</p>
    {!server.configured?<p>{t('Device notifications are not configured. Your inbox still works.')}</p>
      :browser.support==='install'?<p>{t('On iPhone or iPad, add V-House to your Home Screen (iOS 16.4 or later), then open it as a web app and enable notifications here.')}</p>
      :browser.support==='unsupported'?<p>{t('This browser does not support device notifications. Your inbox still works.')}</p>
      :browser.permission==='denied'?<p>{t('Notifications are blocked in your browser or system settings.')}</p>
      :!browser.registration?<p>{t('The web app is not ready for notifications. Refresh and try again.')}</p>
      :active?<p>{t('Enabled for this signed-in device. Your system settings may affect delivery.')}</p>
      :<p>{t('Notifications will use {language}. You can change your notification language above.',{language})}</p>}
    <div className={s.actions}>
      {server.configured&&browser.support==='ready'&&browser.permission!=='denied'&&browser.registration&&!active&&
        <button type="button" className="button primary" disabled={controlsDisabled} onClick={()=>void run(enable)}>{t(browser.subscription?'Reconnect notifications':'Enable notifications')}</button>}
      {(active||server.device)&&<button type="button" className="button" disabled={controlsDisabled} onClick={()=>void run(disable)}>{t('Disable device notifications')}</button>}
      {server.configured&&browser.support==='ready'&&!browser.registration&&<button type="button" className="button" onClick={reload}>{t('Try again')}</button>}
    </div>
    {server.configured&&<label><input type="checkbox" checked={server.includePublications} disabled={controlsDisabled}
      onChange={event=>{const includePublications=event.target.checked;if(action.current)return;
        // Reflect the explicit toggle immediately. The next authoritative
        // reload rolls it back if the request failed.
        setState(previous=>previous?{...previous,server:{...previous.server,includePublications}}:previous);
        void run(async()=>{
        await api(path+'/preferences',{method:'PATCH',body:JSON.stringify({binding:server.binding,includePublications})});
      });}}/>{' '}{t('Also notify me about new posts from makers I follow (all enabled devices)')}</label>}
    {message&&<Status>{message}</Status>}{error&&<Status error>{error}</Status>}
    {loadError&&<><Status error>{loadError}</Status><button type="button" className="button" onClick={reload}>{t('Try again')}</button></>}
    <p><small>{t('Device notifications stop when this sign-in expires or you sign out. You can re-enable them whenever you sign in again.')}</small></p>
  </section>;
}
