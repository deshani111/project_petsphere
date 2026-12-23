"use client";
import { useCallback,useEffect,useState } from "react";
import type { ApiBooking } from "../../lib/booking-api";
export function useBookingDetails(bookingId:string,role:"owner"|"sitter"="owner") {
 const [result,setResult]=useState<{id:string;booking:ApiBooking|null;error:string;previousOwnerReviews:Array<{id:string;rating:number;comment:string|null;publishedAt:string|null;ownerName:string}>}>({id:"",booking:null,error:"",previousOwnerReviews:[]});
 const [attempt,setAttempt]=useState(0);
 const retry=useCallback(()=>setAttempt(n=>n+1),[]);
 useEffect(()=>{
  let gone=false,busy=false; const controller=new AbortController();
  const load=async()=>{
   if(busy)return;busy=true;
   try {
    const response=await fetch((role==="owner"?"/api/bookings/":"/api/sitter/bookings/")+encodeURIComponent(bookingId),{cache:"no-store",signal:controller.signal});
    const data=await response.json();if(!response.ok)throw Object.assign(Error(data.message||"Could not load this booking."),{status:response.status});
    const row:ApiBooking=data.booking;
    if(!gone)setResult({id:bookingId,error:"",booking:row,previousOwnerReviews:role==="sitter"&&Array.isArray(data.previousOwnerReviews)?data.previousOwnerReviews:[]});
   }catch(failure){
    if(!gone){const error=failure as Error & {status?:number};setResult(previous=>({id:bookingId,booking:previous.id===bookingId&&![400,401,403,404].includes(error.status??0)?previous.booking:null,error:error.message,previousOwnerReviews:previous.id===bookingId?previous.previousOwnerReviews:[]}));}
   }finally{busy=false;}
  };
  void load();const onFocus=()=>{if(document.visibilityState==="visible")void load();};
  const timer=window.setInterval(onFocus,10000);window.addEventListener("focus",onFocus);document.addEventListener("visibilitychange",onFocus);
  return()=>{gone=true;controller.abort();window.clearInterval(timer);window.removeEventListener("focus",onFocus);document.removeEventListener("visibilitychange",onFocus);};
 },[bookingId,attempt,role]);
 return {booking:result.id===bookingId?result.booking:null,previousOwnerReviews:result.id===bookingId?result.previousOwnerReviews:[],error:result.id===bookingId?result.error:"",retry};
}
