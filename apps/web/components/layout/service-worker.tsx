"use client";

import { useEffect } from "react";

/** The offline/push worker is registered in production, without requesting notification permission. */
export function ServiceWorker() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    const register = () => navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch(() => undefined);
    function message(event:MessageEvent) {
      if(event.data?.type==="vhouse:notification-incoming"){
        window.dispatchEvent(new Event("vhouse:notification-incoming"));
        window.dispatchEvent(new Event("vhouse:notifications-changed"));
      }else if(event.data?.type==="vhouse:notification-device-changed"){
        window.dispatchEvent(new Event("vhouse:notification-device-changed"));
        window.dispatchEvent(new Event("vhouse:notifications-changed"));
      }else if(event.data?.type==="vhouse:session-sync"){
        window.dispatchEvent(new CustomEvent("vhouse:session",{detail:{fromWorker:true}}));
      }
    }
    function session(event:Event){
      if(!(event as CustomEvent).detail?.fromWorker)navigator.serviceWorker.controller?.postMessage({type:"vhouse:session-changed"});
    }
    navigator.serviceWorker.addEventListener("message",message);
    window.addEventListener("vhouse:session",session);
    if(process.env.NODE_ENV === "production"){
      if (document.readyState === "complete") void register();
      else window.addEventListener("load", register, { once: true });
    }
    return ()=>{
      window.removeEventListener("load",register);
      window.removeEventListener("vhouse:session",session);
      navigator.serviceWorker.removeEventListener("message",message);
    };
  }, []);
  return null;
}
