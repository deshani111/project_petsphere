"use client";
import { useEffect,useRef,useTransition } from "react";
import { useRouter } from "next/navigation";
export function BookingRefresh(){
 const router=useRouter();
 const [pending,startTransition]=useTransition();
 const refreshing=useRef(false);
 const lastRefreshAt=useRef(Date.now());
 useEffect(()=>{if(!pending)refreshing.current=false;},[pending]);
 useEffect(()=>{
  const refresh=()=>{if(document.visibilityState!=="visible"||refreshing.current||Date.now()-lastRefreshAt.current<60000)return;refreshing.current=true;lastRefreshAt.current=Date.now();startTransition(()=>router.refresh());};
  const timer=window.setInterval(refresh,60000);
  window.addEventListener("focus",refresh);
  document.addEventListener("visibilitychange",refresh);
  return()=>{window.clearInterval(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
 },[router,startTransition]);
 return null;
}
