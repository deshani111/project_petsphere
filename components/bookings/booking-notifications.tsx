"use client";
import { useEffect,useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
export function BookingNotifications({role}:{role:"owner"|"sitter"}){
 const [open,setOpen]=useState(false),[rows,setRows]=useState<{notification_id:string;link:string|null;message:string|null;is_read:boolean}[]>([]),[error,setError]=useState("");
 useEffect(()=>{
  let gone=false,failures=0,timer=0;
  let active:AbortController|null=null;
  const schedule=(delay:number)=>{window.clearTimeout(timer);timer=window.setTimeout(()=>void load(),delay);};
  const load=async()=>{
   if(gone||active)return;
   if(document.visibilityState!=="visible"){schedule(15000);return;}
   const controller=new AbortController();active=controller;
   try{const response=await fetch("/api/"+role+"/notifications",{cache:"no-store",signal:controller.signal});const data=await response.json();if(!response.ok)throw Error(data.message);if(!gone){setRows(data.notifications??[]);failures=0;}}
   catch{if(!gone&&!controller.signal.aborted)failures=Math.min(failures+1,5);}
   finally{if(active===controller)active=null;if(!gone)schedule(failures?Math.min(15000*2**failures,120000):15000);}
  };
  const resume=()=>{if(document.visibilityState==="visible"){window.clearTimeout(timer);void load();}};
  void load();window.addEventListener("focus",resume);document.addEventListener("visibilitychange",resume);
  return()=>{gone=true;active?.abort();window.clearTimeout(timer);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);};
 },[role]);
 return <div className="relative">
 <button type="button" aria-label="Booking notifications" aria-expanded={open} className="relative grid size-10 place-items-center rounded-lg text-[#75686A] hover:bg-[#FFF1F2]" onClick={()=>setOpen(!open)}>
 <Bell size={16}/>{rows.some(item=>!item.is_read)&&<span className="absolute right-1 top-1 size-2 rounded-full bg-[#A13D3F]"/>}
 </button>
 {open&&<div className="absolute right-0 top-12 z-40 max-h-80 w-72 overflow-auto rounded-xl border border-[#ead1cf] bg-white p-3 shadow-lg">
 <div className="mb-2 flex justify-between"><b className="text-sm">Notifications</b><button type="button" aria-label="Close notifications" onClick={()=>setOpen(false)}>×</button></div>
 {!rows.length&&<p className="text-xs">No notifications yet.</p>}
 {rows.map(item=><Link key={item.notification_id} href={item.link?.startsWith("/"+role+"/")?item.link:"/"+role+"/bookings"} className="mb-2 block rounded-lg bg-[#fff8f7] p-2 text-xs" onClick={()=>{
  setOpen(false);void fetch("/api/"+role+"/notifications",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({id:item.notification_id})}).then(r=>{if(!r.ok)throw Error();setRows(old=>old.map(row=>row.notification_id===item.notification_id?{...row,is_read:true}:row));}).catch(()=>setError("Could not mark notification as read."));
 }}>{!item.is_read&&"● "}{item.message}</Link>)}
 {error&&<p role="alert" className="text-xs text-[#a13d3f]">{error}</p>}
 </div>}
 </div>;
}
