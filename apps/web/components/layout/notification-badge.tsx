"use client";
import { Bell } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { api } from "../../lib/api";
import { setDeviceBadge } from "../../lib/device-notifications";
import Link from "../ui/locale-link";
import { useFormats, useTranslator } from "../ui/locale-provider";
import styles from "./notification-badge.module.css";

export function useNotificationCount(handle?: string) {
  const [state,setState]=useState<{handle:string;count:number}>();
  useEffect(()=>{
    if(!handle){void setDeviceBadge(0);return;}
    let request:AbortController|undefined;
    function refresh(){
      if(document.hidden||navigator.onLine===false)return;
      request?.abort();
      const controller=new AbortController();request=controller;
      api<{unreadCount:number;badgeEnabled?:boolean}>('/hub/notifications/unread-count?handle='+encodeURIComponent(handle!),{signal:controller.signal}).then(value=>{
        if(!controller.signal.aborted){setState({handle:handle!,count:value.unreadCount});void setDeviceBadge(value.badgeEnabled===true?value.unreadCount:0);}
      }).catch(()=>{if(!controller.signal.aborted){setState(undefined);void setDeviceBadge(0);}});
    }
    function sessionChanged(){request?.abort();setState(undefined);void setDeviceBadge(0);refresh();}
    function visibilityChanged(){if(document.hidden){request?.abort();setState(undefined);}else sessionChanged();}
    refresh();
    const timer=window.setInterval(refresh,60000);
    window.addEventListener('focus',sessionChanged);
    window.addEventListener('online',refresh);
    window.addEventListener('vhouse:notifications-changed',refresh);
    window.addEventListener('vhouse:session',sessionChanged);
    document.addEventListener('visibilitychange',visibilityChanged);
    return ()=>{request?.abort();window.clearInterval(timer);window.removeEventListener('focus',sessionChanged);window.removeEventListener('online',refresh);window.removeEventListener('vhouse:notifications-changed',refresh);window.removeEventListener('vhouse:session',sessionChanged);document.removeEventListener('visibilitychange',visibilityChanged);};
  },[handle]);
  return handle&&state?.handle===handle?state.count:0;
}

export const badgeAnchor=styles.anchor;
export function NotificationBadge({count,descriptionId}:{count:number;descriptionId?:string}) {
  const t=useTranslator(),formats=useFormats();
  if(count<1)return null;
  return <><span className={styles.badge} aria-hidden data-unread-count={count}>{count>99?'99+':formats.formatNumber(count)}</span>{descriptionId&&<span id={descriptionId} className={styles.description}>{t('Unread notifications: {count}',{count:formats.formatNumber(count)})}</span>}</>;
}
export function NotificationBell({count,className='icon-button'}:{count:number;className?:string}) {
  const t=useTranslator(),description=useId();
  return <Link className={className+' '+badgeAnchor} href="/notifications" aria-label={t('Notifications')} aria-describedby={count>0?description:undefined} title={t('Notifications')}><Bell size={18} aria-hidden/><NotificationBadge count={count} descriptionId={description}/></Link>;
}
