import assert from "node:assert/strict";
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync,existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import ts from "typescript";
import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import { PrismaClient } from "../app/generated/prisma/client.js";
import { PrismaPg } from "@prisma/adapter-pg";
import { calculateLines,inclusiveDayCount,sanitizeDraft,exceedsCapacity,serviceDateMode,unitOf } from "../modules/bookings/booking-rules.mjs";

const fixtureDraft=(date="2027-01-04")=>({
 serviceIds:["1","2"],petIds:["1","2"],startDate:date,endDate:"2027-01-07",dropOff:"09:00",pickUp:"17:00",
 schedules:{"2":{date,time:"10:00",duration:60}},notes:{health:"No chicken"},petNotes:{"2":{health:"Medication with food"}},
});
test("pricing uses exact minor units, inclusive service days and explicit per-pet basis",()=>{
 const draft=sanitizeDraft(fixtureDraft());
 const offerings=[
 {service_type_id:1n,service_type:{name:"Boarding"},price:"8500.10",pricing_unit:"night",pricing_basis:"booking",duration_minutes:60,is_active:true},
 {service_type_id:2n,service_type:{name:"Custom Care"},price:"3000.05",pricing_unit:"session",pricing_basis:"pet",duration_minutes:60,is_active:true},
 ];
 const result=calculateLines(draft,offerings,new Date("2027-01-01"));
 assert.equal(result.total,"40000.50");
 assert.equal(result.lines[0].unit,"day");
 assert.equal(result.lines[0].quantity,4);
 assert.equal(result.lines[0].petMultiplier,1);
 assert.equal(result.lines[1].quantity,1);
 assert.equal(result.lines[1].petMultiplier,2);
 assert.equal(result.lines[1].basis,"pet");
 assert.equal(result.fee,"0.00");
 assert.equal(unitOf("per hours"),"hour");
 assert.equal(exceedsCapacity([{start:0,end:10,weight:1},{start:10,end:20,weight:1}],1),false);
 assert.equal(exceedsCapacity([{start:0,end:10,weight:2}],1),true);
 assert.throws(()=>sanitizeDraft({...draft,petIds:["1","1"]}));
 assert.throws(()=>sanitizeDraft({...draft,startDate:"2027-02-30"}));
 assert.throws(()=>calculateLines({...draft,startDate:"2020-01-01"},offerings));
 assert.throws(()=>calculateLines(draft,[offerings[0]],new Date("2027-01-01")));
 assert.equal(calculateLines({...draft,serviceIds:["2"],startDate:null,endDate:null,schedules:{"2":{date:"2027-01-04",time:"10:00",duration:120}}},
   [{...offerings[1],service_type:{name:"Hourly Care"},pricing_unit:"hour"}],new Date("2027-01-01")).total,"12000.20");
});

test("each named service uses its required date mode and rate calculation",()=>{
 const offerings=[
  {service_type_id:1n,service_type:{name:"Pet Sitting"},price:"5000.00",pricing_unit:"session",pricing_basis:"pet",duration_minutes:60,is_active:true},
  {service_type_id:2n,service_type:{name:"Pet Boarding"},price:"8500.00",pricing_unit:"night",pricing_basis:"booking",duration_minutes:60,is_active:true},
  {service_type_id:3n,service_type:{name:"Pet Walking"},price:"4000.00",pricing_unit:"hour",pricing_basis:"booking",duration_minutes:60,is_active:true},
  {service_type_id:4n,service_type:{name:"Dog Training"},price:"6000.00",pricing_unit:"session",pricing_basis:"booking",duration_minutes:60,is_active:true},
  {service_type_id:5n,service_type:{name:"Pet Grooming"},price:"3000.00",pricing_unit:"session",pricing_basis:"pet",duration_minutes:60,is_active:true},
 ];
 const rangeDraft={serviceIds:["1"],petIds:["1","2"],startDate:"2027-12-05",endDate:"2027-12-08",dropOff:"09:00",pickUp:"17:00",schedules:{}};
 const sitting=calculateLines(rangeDraft,offerings,new Date("2027-12-01"));
 assert.equal(sitting.lines[0].quantity,4);
 assert.equal(sitting.lines[0].petMultiplier,1);
 assert.equal(sitting.lines[0].total,"20000.00");
 const boarding=calculateLines({...rangeDraft,serviceIds:["2"]},offerings,new Date("2027-12-01"));
 assert.equal(boarding.lines[0].quantity,4);
 assert.equal(boarding.lines[0].total,"34000.00");
 assert.equal(inclusiveDayCount("2027-12-05","2027-12-08"),4);
 assert.equal(inclusiveDayCount("2027-12-05","2027-12-05"),1);

 for(const [id,total] of [["3","4000.00"],["4","6000.00"],["5","3000.00"]]){
  const session=calculateLines({
   serviceIds:[id],petIds:id==="5"?["1","2"]:["1"],startDate:null,endDate:null,dropOff:"09:00",pickUp:"17:00",
   schedules:{[id]:{date:"2027-12-05",time:"10:00",duration:60}},
  },offerings,new Date("2027-12-01"));
  assert.equal(session.lines[0].unit,"session");
  assert.equal(session.lines[0].quantity,1);
  if(id==="5")assert.equal(session.lines[0].petMultiplier,1);
  assert.equal(session.total,total);
 }
 assert.equal(serviceDateMode("Dog Walking","day"),"session");
 assert.equal(serviceDateMode("Pet Training","night"),"session");
 assert.equal(serviceDateMode("Pet Sitting","session"),"range");
 assert.throws(()=>calculateLines({...rangeDraft,endDate:null},offerings,new Date("2027-12-01")));
 assert.throws(()=>calculateLines({...rangeDraft,endDate:"2027-12-04"},offerings,new Date("2027-12-01")));
 assert.throws(()=>calculateLines({...rangeDraft,startDate:"2027-11-30"},offerings,new Date("2027-12-01")));
 assert.throws(()=>calculateLines({
  serviceIds:["3"],petIds:["1"],startDate:null,endDate:null,schedules:{},
 },offerings,new Date("2027-12-01")));
 assert.throws(()=>calculateLines({
  serviceIds:["3"],petIds:["1"],startDate:null,endDate:null,schedules:{"3":{date:"2027-11-30",time:"10:00",duration:60}},
 },offerings,new Date("2027-12-01")));
 assert.throws(()=>sanitizeDraft({
  serviceIds:["3"],petIds:["1"],startDate:null,endDate:null,schedules:{"3":{date:["2027-12-05","2027-12-06"],time:"10:00",duration:60}},
 }));
 const mixed=calculateLines({
  ...rangeDraft,serviceIds:["2","3"],schedules:{"3":{date:"2027-12-10",time:"10:00",duration:60}},
 },offerings,new Date("2027-12-01"));
 assert.equal(mixed.lines[0].quantity,4);
 assert.equal(mixed.lines[1].quantity,1);
 assert.equal(mixed.total,"38000.00");
});

test("owner/sitter booking APIs enforce ownership, persist multi-selection and serialize decisions",async t=>{
 const db=await PGlite.create(),server=new PGLiteSocketServer({db,port:0,host:"127.0.0.1",maxConnections:10});
 let prisma,hooks;
 const scope=new AsyncLocalStorage();
 t.after(async()=>{hooks?.deregister();await prisma?.$disconnect();if(prisma)await server.stop();await db.close();delete globalThis.bookingTest;});
 await db.exec(readFileSync(new URL("./fixtures/booking-baseline.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261021143000_add_user_account_status/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261119090000_owner_profile_features/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261118090000_multi_service_bookings/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261120150000_payhere_sandbox/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261205090000_sitter_finance/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261205093000_payment_chargeback/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261205094500_payout_retry/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261205100000_nullable_gateway_charges/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261208110000_finance_release_audit/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261208120000_payout_allocation_and_bank_account/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261212120000_review_system/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261213100000_account_deletion_anonymization/migration.sql",import.meta.url),"utf8"));
 await db.exec(readFileSync(new URL("../prisma/migrations/20261213110000_review_booking_event_outbox/migration.sql",import.meta.url),"utf8"));
 await db.exec("INSERT INTO users(user_id,first_name,last_name,email,password_hash,role) VALUES (10,'Owner','A','owner@test.invalid','unused','pet_owner'),(20,'Sitter','A','sitter@test.invalid','unused','pet_sitter'),(30,'Owner','B','other-owner@test.invalid','unused','pet_owner'),(40,'Sitter','B','other-sitter@test.invalid','unused','pet_sitter');"+
 "INSERT INTO pet_owner(owner_id,user_id) VALUES(1,10),(2,30);"+
 "INSERT INTO pet_sitter(sitter_id,user_id,is_verified,boarding_capacity) VALUES(1,20,true,2),(2,40,true,2);"+
 "INSERT INTO pet(pet_id,owner_id,pet_name) VALUES(1,1,'Cooper'),(2,1,'Luna'),(3,2,'Other pet');"+
 "INSERT INTO service_type(service_type_id,name) VALUES(1,'Boarding'),(2,'Grooming'),(3,'Training');"+
 "INSERT INTO pet_sitter_service(sitter_id,service_type_id,price,pricing_unit,pricing_basis) VALUES(1,1,8500.10,'night','booking'),(1,2,3000.05,'session','pet'),(2,1,100,'night','booking');");
 await server.start();
 prisma=new PrismaClient({adapter:new PrismaPg({connectionString:"postgres://postgres:postgres@"+server.getServerConn()+"/postgres?sslmode=disable",max:1})});
 globalThis.bookingTest={prisma,scope};
 const source=(value)=>"data:text/javascript,"+encodeURIComponent(value);
 hooks=registerHooks({
  resolve(specifier,context,next){
   if(specifier.endsWith("/lib/prisma")||specifier.endsWith("/lib/prisma.js"))return {url:source("export const prisma=globalThis.bookingTest.prisma;"),shortCircuit:true};
   if(specifier.endsWith("/lib/session"))return {url:source("export const getCurrentSession=async()=>globalThis.bookingTest.scope.getStore()??null; export const getCurrentOwnerId=async()=>{const s=globalThis.bookingTest.scope.getStore();return s?.role==='pet_owner'?BigInt(s.ownerId):null;};"),shortCircuit:true};
   if(specifier.endsWith("/modules/sitter/sitter.service"))return {url:source("export const getCurrentSitter=async()=>{const s=globalThis.bookingTest.scope.getStore();return s?.role==='pet_sitter'?{sitter_id:BigInt(s.sitterId),user_id:BigInt(s.sub)}:null;};"),shortCircuit:true};
   if(specifier.endsWith("/modules/admin/admin.service"))return {url:source("export const getCurrentAdmin=async()=>{const s=globalThis.bookingTest.scope.getStore();return s?.role==='admin'?{id:s.sub}:null;};"),shortCircuit:true};
   if(specifier.startsWith(".")&&!/\.[mc]?js$/.test(specifier)&&context.parentURL?.startsWith("file:")&&!context.parentURL.includes("/node_modules/")){
    for(const extension of [".js",".ts"]){const path=new URL(specifier+extension,context.parentURL);if(existsSync(fileURLToPath(path)))return next(path.href,context);}
   }
   return next(specifier,context);
  },
  load(url,context,next){
   if(url.startsWith("file:")&&url.endsWith(".ts"))return {format:"module",source:ts.transpileModule(readFileSync(fileURLToPath(url),"utf8"),{compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}}).outputText,shortCircuit:true};
   return next(url,context);
  }
 });
 const create=await import("../app/api/bookings/route.ts"),drafts=await import("../app/api/bookings/drafts/route.js"),draftRoute=await import("../app/api/bookings/drafts/[id]/route.js"),
 quotes=await import("../app/api/bookings/quote/route.js"),decision=await import("../app/api/sitter/bookings/[id]/route.js"),ownerDetails=await import("../app/api/bookings/[id]/route.js"),
 service=await import("../modules/bookings/booking.service.js"),chat=await import("../app/api/bookings/[id]/messages/route.js"),
 releaseRoute=await import("../app/api/admin/earnings/[id]/release/route.js"),
 bankAccountRoute=await import("../app/api/sitter/finance/bank-account/route.js"),
 payoutRequestRoute=await import("../app/api/sitter/finance/payouts/route.js"),
 payoutUpdateRoute=await import("../app/api/admin/payouts/[id]/route.js"),
 payoutRevealRoute=await import("../app/api/admin/payouts/[id]/bank-details/route.js"),
 payoutReviewRoute=await import("../app/api/admin/payouts/[id]/review/route.js"),
 sitterEarningsRoute=await import("../app/api/sitter/earnings/route.js"),
 finance=await import("../modules/finance/finance.service.js"),
 adminUsers=await import("../modules/admin/users.service.js"),
 reviewSystem=await import("../modules/reviews/review-system.service.js");
 const owner={role:"pet_owner",sub:"10",ownerId:"1"},sitter={role:"pet_sitter",sub:"20",sitterId:"1"},otherOwner={role:"pet_owner",sub:"30",ownerId:"2"},otherSitter={role:"pet_sitter",sub:"40",sitterId:"2"},admin={role:"admin",sub:"10"};
 const call=(user,fn,method="GET",body,params={},query="")=>scope.run(user,()=>fn(new Request("http://localhost/api/bookings"+query,{method,headers:{"Content-Type":"application/json"},body:body?JSON.stringify(body):undefined}),{params:Promise.resolve(params)}));
 const ok=async(...args)=>{const res=await call(...args),data=await res.json();assert.ok(res.ok,JSON.stringify(data));return data;};
 async function prepare(data=fixtureDraft()){
  const row=await ok(owner,drafts.POST,"POST",{sitterId:"1"});
  data=JSON.parse(JSON.stringify(data).replaceAll("2027",String(new Date().getFullYear()+1)));
  await ok(owner,draftRoute.PATCH,"PATCH",{data,version:0},{id:row.id});return row.id;
 }
 assert.equal((await call(null,create.POST,"POST",{draftId:"x"})).status,401);
 assert.equal((await call(owner,drafts.POST,"POST",{sitterId:"999"})).status,409);
 await prisma.pet_sitter.update({where:{sitter_id:1n},data:{profile_image:"/sitter-photo.webp",professional_title:"Pet care specialist",address:"12 Test Road, Test City",service_area:"Test City"}});
 await prisma.pet.update({where:{pet_id:1n},data:{photo:"/cooper.webp",breed:"Golden Retriever",species:"Dog",age:4,weight_kg:"25.50"}});
 await prisma.pet_sitter.updateMany({data:{pet_preferences:JSON.stringify({species:["dog","cat","bird","other"]})}});
 await prisma.pet.updateMany({data:{species:"Dog"}});
 const id=await prepare();
 assert.equal((await call(otherOwner,draftRoute.GET,"GET",undefined,{id})).status,404);
 assert.equal((await ok(owner,draftRoute.GET,"GET",undefined,{id})).data.serviceIds.length,2);
 assert.equal((await call(owner,draftRoute.PATCH,"PATCH",{data:fixtureDraft(),version:0},{id})).status,409);
 const quote=await ok(owner,quotes.POST,"POST",{draftId:id});
 assert.equal(quote.total,"37000.45");
 assert.equal((await call(owner,quotes.POST,"POST",{draftId:id,data:{...fixtureDraft(),petIds:["3"]}})).status,403);
 assert.equal((await call(owner,quotes.POST,"POST",{draftId:id,data:{...fixtureDraft(),serviceIds:["3"]}})).status,409);
 const results=await Promise.all([ok(owner,create.POST,"POST",{draftId:id,totalAmount:1,status:"confirmed",sitterId:"2"}),ok(owner,create.POST,"POST",{draftId:id})]);
 const bookingId=results[0].bookingId;assert.equal(bookingId,results[1].bookingId);
 const booking=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking;
 assert.equal(booking.status,"pending");assert.equal(booking.pets.length,2);assert.equal(booking.services.length,2);assert.equal(booking.total,"37000.45");
 assert.equal((await prisma.pet.findUnique({where:{pet_id:2n}})).medical_notes,null);
 assert.equal(booking.sitter.address,null,"pending requests must not expose a sitter home address");assert.equal(booking.sitter.area,"Test City");
 assert.equal(booking.sitter.photo,"/sitter-photo.webp");assert.equal(booking.pets[0].photo,"/cooper.webp");assert.equal(booking.pets[0].age,4);assert.equal(booking.pets[0].weight,"25.5");
 assert.equal(booking.paymentSummary.status,"unpaid");assert.equal(booking.paymentSummary.canCheckout,false);assert.equal(booking.history[0].status,"pending");
 assert.equal(booking.sitter.id,"1");assert.equal(booking.pets[1].instructions.health,"Medication with food");
 assert.equal(await prisma.notification.count({where:{type:"booking_request"}}),1);
 assert.equal((await service.listSitterBookings(1n)).length,1);assert.equal((await service.listSitterBookings(2n)).length,0);
 assert.equal((await call(otherSitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:bookingId})).status,404);
 assert.equal((await call(otherOwner,ownerDetails.GET,"GET",undefined,{id:bookingId})).status,404);
 assert.equal((await call(owner,decision.PATCH,"PATCH",{status:"confirmed"},{id:bookingId})).status,401);
 assert.equal((await ok(sitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:bookingId})).booking.status,"confirmed");
 assert.equal((await call(sitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:bookingId})).status,409);
 assert.equal((await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking.status,"confirmed");
 assert.equal(await prisma.payment.count(),0,"acceptance must not process payment");
 assert.equal((await call(otherSitter,chat.GET,"GET",undefined,{id:bookingId})).status,404);
 await ok(owner,chat.POST,"POST",{text:"Cooper needs his medication."},{id:bookingId});
 assert.equal((await ok(sitter,chat.GET,"GET",undefined,{id:bookingId})).messages[0].mine,false);
 assert.equal((await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking.status,"confirmed");
 assert.equal(await prisma.notification.count({where:{user_id:10n,type:"booking_status"}}),1);
 // Another request for the same capacity cannot be submitted after confirmation.
 assert.equal((await call(owner,create.POST,"POST",{draftId:await prepare()})).status,409);
 // Price snapshots never change after a sitter edits current prices.
 await prisma.pet_sitter_service.updateMany({where:{sitter_id:1n},data:{price:"1.00"}});
 assert.equal((await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking.total,"37000.45");
 const rejectedDraft=await prepare({...fixtureDraft("2027-02-01"),endDate:"2027-02-04",schedules:{"2":{date:"2027-02-01",time:"10:00",duration:60}}});
 const rejected=(await ok(owner,create.POST,"POST",{draftId:rejectedDraft})).bookingId;
 const rejection=await ok(sitter,decision.PATCH,"PATCH",{status:"rejected",reason:"Not able to provide medication care"},{id:rejected});
 assert.equal(rejection.booking.rejectionReason,"Not able to provide medication care");
 assert.ok(rejection.booking.decidedAt);
 assert.equal((await call(sitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:rejected})).status,409);
 // Concurrent decisions on overlapping pending requests must serialize at the sitter row.
 const march={...fixtureDraft("2027-03-01"),endDate:"2027-03-04",schedules:{"2":{date:"2027-03-01",time:"10:00",duration:60}}};
 const a=(await ok(owner,create.POST,"POST",{draftId:await prepare(march)})).bookingId;
 const b=(await ok(owner,create.POST,"POST",{draftId:await prepare(march)})).bookingId;
 const competing=await Promise.all([call(sitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:a}),call(sitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:b})]);
 assert.deepEqual(competing.map(r=>r.status).sort(),[200,409]);
 // A back-to-back appointment is valid even during an ongoing boarding stay.
 const visitDraft=await prepare({...fixtureDraft(),serviceIds:["2"],petIds:["1"],startDate:null,endDate:null,schedules:{"2":{date:"2027-01-04",time:"11:00",duration:60}}});
 const visit=(await ok(owner,create.POST,"POST",{draftId:visitDraft})).bookingId;
 assert.equal((await ok(sitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:visit})).booking.status,"confirmed");
 // Existing owner pet backend remains the source of truth when returning from Add Pet.
 await prisma.pet.create({data:{pet_id:4n,owner_id:1n,pet_name:"New pet",species:"Dog"}});
 const returned=await prepare({...fixtureDraft("2027-04-01"),endDate:"2027-04-04",petIds:["1","4"],schedules:{"2":{date:"2027-04-01",time:"10:00",duration:60}}});
 assert.deepEqual((await ok(owner,draftRoute.GET,"GET",undefined,{id:returned})).data.petIds,["1","4"]);
 // Availability and blocked-date checks are re-run at acceptance.
 const pendingId=(await ok(owner,create.POST,"POST",{draftId:returned})).bookingId;
 await prisma.sitter_unavailable_date.create({data:{sitter_id:1n,unavailable_date:new Date((new Date().getFullYear()+1)+"-04-02T00:00:00Z")}});
 assert.equal((await call(sitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:pendingId})).status,409);
 await prisma.booking_draft.update({where:{draft_id:returned},data:{expires_at:new Date("2020-01-01")}});
 assert.equal((await ok(owner,create.POST,"POST",{draftId:returned})).bookingId,pendingId,"retries of committed requests survive draft expiry");
 // Booking-details reads must stay bound to the requested ID and participant.
 assert.equal((await call(null,ownerDetails.GET,"GET",undefined,{id:bookingId})).status,401);
 assert.equal((await call(sitter,ownerDetails.GET,"GET",undefined,{id:bookingId})).status,401);
 assert.equal((await call(owner,ownerDetails.GET,"GET",undefined,{id:"invalid"})).status,400);
 assert.equal((await call(owner,ownerDetails.GET,"GET",undefined,{id:"999999"})).status,404);
 assert.equal((await call(otherSitter,decision.GET,"GET",undefined,{id:bookingId})).status,404);
 const first=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking;
 const second=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:rejected})).booking;
 assert.equal(first.id,bookingId);assert.equal(second.id,rejected);assert.equal(second.status,"rejected");
 assert.equal(first.sitter.name,"Sitter A");assert.equal(first.sitter.address,"12 Test Road, Test City");assert.equal(first.sitter.title,"Pet care specialist");
 assert.equal(first.owner.name,"Owner A");assert.deepEqual(first.pets.map(p=>p.id),["1","2"]);
 assert.equal(JSON.parse(first.notes).health,"No chicken");assert.equal(first.dropOff,"09:00");assert.equal(first.pickUp,"17:00");
 assert.equal(first.services[0].quantity,4);assert.equal(first.services[0].unit,"day");assert.equal(first.services[1].unit,"session");assert.equal(first.services[1].quantity,1);
 assert.equal(first.services[0].price,"8500.1");assert.equal(first.services[0].startsAt.slice(11,16),"03:30");
 assert.equal(first.pricing.subtotal,"37000.45");assert.equal(first.pricing.matchesLines,true);
 assert.equal(first.paymentSummary.status,"unpaid");assert.equal(first.paymentSummary.paid,"0.00");assert.equal(first.paymentSummary.outstanding,"37000.45");assert.equal(first.paymentSummary.canCheckout,true);
 assert.deepEqual(first.history.map(h=>h.status),["pending","confirmed"]);
 const sitterRead=(await ok(sitter,decision.GET,"GET",undefined,{id:bookingId})).booking;
 assert.deepEqual(sitterRead.services,first.services);assert.deepEqual(sitterRead.pets,first.pets);
 assert.equal(JSON.stringify(first).includes("password_hash"),false);assert.equal(JSON.stringify(first).includes("medical_report"),false);
 // Payment status comes only from saved transactions, independent of acceptance.
 const payment=await prisma.payment.create({data:{booking_id:BigInt(bookingId),amount:"10000.10",status:"completed",payment_method:"test transfer",transaction_ref:"REAL-SAVED-REF",invoice_number:"SAVED-INVOICE"}});
 let paid=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking;
 assert.equal(paid.paymentSummary.status,"partially_paid");assert.equal(paid.paymentSummary.paid,"10000.10");assert.equal(paid.paymentSummary.outstanding,"27000.35");
 assert.equal(paid.payments[0].reference,"REAL-SAVED-REF");assert.equal(paid.payments[0].method,"test transfer");assert.equal(paid.payments[0].invoiceNumber,"SAVED-INVOICE");
 const nextPayment=await prisma.payment.create({data:{booking_id:BigInt(bookingId),amount:"27000.35",status:"pending"}});
 paid=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking;assert.equal(paid.paymentSummary.canCheckout,false);assert.equal(paid.paymentSummary.paid,"10000.10");
 await prisma.payment.update({where:{payment_id:nextPayment.payment_id},data:{status:"completed"}});
 paid=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking;
 assert.equal(paid.status,"confirmed");assert.equal(paid.paymentSummary.status,"paid");assert.equal(paid.paymentSummary.outstanding,"0.00");assert.equal(paid.paymentSummary.canCheckout,false);
 await prisma.payment.update({where:{payment_id:nextPayment.payment_id},data:{status:"refunded"}});
 paid=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:bookingId})).booking;
 assert.equal(paid.paymentSummary.refunded,"27000.35");assert.equal(paid.paymentSummary.paid,"10000.10");assert.equal(paid.paymentSummary.canCheckout,false);
 assert.equal((await prisma.payment.findUnique({where:{payment_id:payment.payment_id}})).status,"completed");
 const cancelled=(await ok(sitter,decision.PATCH,"PATCH",{status:"cancelled",reason:"Owner requested a schedule change"},{id:bookingId})).booking;
 assert.equal(cancelled.status,"cancelled");assert.equal(cancelled.cancellationReason,"Owner requested a schedule change");assert.equal(cancelled.history.at(-1).status,"cancelled");assert.equal(cancelled.paymentSummary.canCheckout,false);
 assert.equal((await call(sitter,decision.PATCH,"PATCH",{status:"completed"},{id:bookingId})).status,409);
 assert.equal((await ok(sitter,decision.PATCH,"PATCH",{status:"in_progress"},{id:visit})).booking.status,"in_progress");
 await prisma.$executeRawUnsafe("ALTER TABLE notification ADD CONSTRAINT test_review_completion_notification_failure CHECK (type <> 'review_available')");
 try {
  const completionDespiteReviewNotificationFailure=await ok(sitter,decision.PATCH,"PATCH",{status:"completed"},{id:visit});
  assert.equal(completionDespiteReviewNotificationFailure.booking.status,"completed");
  assert.equal(await prisma.notification.count({where:{dedupe_key:{startsWith:`review:available:${visit}:`}}}),0);
  const queuedReviewEvent=await prisma.review_booking_event.findUnique({where:{booking_id:BigInt(visit)}});
  assert.equal(queuedReviewEvent.status,"PENDING");assert.equal(queuedReviewEvent.attempts,1);assert.ok(queuedReviewEvent.last_error);
 } finally {
  await prisma.$executeRawUnsafe("ALTER TABLE notification DROP CONSTRAINT test_review_completion_notification_failure");
 }
 const retriedReviewEvents=await reviewSystem.processReviewBookingEvents(10);
 assert.deepEqual(retriedReviewEvents,{scanned:1,processed:1,failed:0});
 assert.equal((await prisma.review_booking_event.findUnique({where:{booking_id:BigInt(visit)}})).status,"PROCESSED");
 assert.equal(await prisma.notification.count({where:{dedupe_key:{startsWith:`review:available:${visit}:`}}}),2);
 // Historical bookings have a real saved total but no invented service snapshot.
 const legacy=await prisma.booking.create({data:{owner_id:1n,pet_id:1n,status:"completed",total_amount:"789.10",notes:"Saved legacy care instructions"}});
 const older=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:String(legacy.booking_id)})).booking;
 assert.equal(older.sitter,null);assert.equal(older.total,"789.1");assert.deepEqual(older.services,[]);assert.equal(older.pricing.subtotal,null);assert.equal(older.notes,"Saved legacy care instructions");
 await prisma.booking.update({where:{booking_id:legacy.booking_id},data:{total_amount:null}});
 const unknown=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:String(legacy.booking_id)})).booking;
 assert.equal(unknown.pricing.totalKnown,false);assert.equal(unknown.paymentSummary.outstanding,null);assert.equal(unknown.paymentSummary.canCheckout,false);
 // Report discrepancies; never rewrite a persisted booking amount from line items.
 await prisma.booking.update({where:{booking_id:BigInt(rejected)},data:{total_amount:"9.99"}});
 const mismatch=(await ok(owner,ownerDetails.GET,"GET",undefined,{id:rejected})).booking;
 assert.equal(mismatch.total,"9.99");assert.equal(mismatch.pricing.matchesLines,false);

 // Both Messages pages use a real unified inbox, retaining booking/direct separation.
 const inbox=await import("../app/api/messages/route.js"),direct=await import("../app/api/messages/[userId]/route.js");
 assert.equal((await call(null,inbox.GET)).status,401);
 const ownerInbox=await ok(owner,inbox.GET),sitterInbox=await ok(sitter,inbox.GET);
 const bookingThread=ownerInbox.conversations.find(thread=>thread.bookingId===bookingId);
 assert.equal(bookingThread.name,"Sitter A");assert.equal(bookingThread.userId,"20");
 assert.equal(bookingThread.preview,"Cooper needs his medication.");
 assert.ok(sitterInbox.conversations.find(thread=>thread.bookingId===bookingId).unread>0);
 assert.equal((await ok(otherOwner,inbox.GET)).conversations.some(thread=>thread.bookingId===bookingId),false);
 assert.equal((await ok(otherSitter,inbox.GET)).conversations.some(thread=>thread.bookingId===bookingId),false);
 const bookingMessages=await ok(sitter,chat.GET,"GET",undefined,{id:bookingId});
 await ok(sitter,chat.PATCH,"PATCH",{through:bookingMessages.messages.at(-1).id},{id:bookingId});
 assert.equal((await ok(sitter,inbox.GET)).conversations.find(thread=>thread.bookingId===bookingId).unread,0);
 assert.equal((await call(otherOwner,direct.GET,"GET",undefined,{userId:"20"})).status,404);
 assert.equal((await call(owner,direct.POST,"POST",{text:"x".repeat(2001)},{userId:"20"})).status,400);
 const directMessage=await ok(owner,direct.POST,"POST",{text:"Existing direct conversations still work."},{userId:"20"});
 assert.equal(directMessage.mine,true);assert.equal(typeof directMessage.sentAt,"string");
 const directThread=await ok(sitter,direct.GET,"GET",undefined,{userId:"10"});
 assert.equal(directThread.messages.length,1);assert.equal(directThread.messages[0].text,"Existing direct conversations still work.");assert.equal(directThread.messages[0].mine,false);
 const allThreads=await ok(sitter,inbox.GET);
 assert.equal(allThreads.conversations.find(thread=>thread.id==="user:10").unread,1);
 await ok(sitter,direct.PATCH,"PATCH",{through:directMessage.id},{userId:"10"});
 assert.equal((await ok(sitter,inbox.GET)).conversations.find(thread=>thread.id==="user:10").unread,0);
 assert.equal((await ok(sitter,chat.GET,"GET",undefined,{id:bookingId})).messages.length,bookingMessages.messages.length,"direct messages must not appear in a booking thread");
 const reply=await ok(sitter,chat.POST,"POST",{text:"An isolated test reply."},{id:bookingId});assert.equal(reply.mine,true);assert.equal(typeof reply.sentAt,"string");
 for(let n=0;n<42;n++)await prisma.message.create({data:{sender_id:10n,receiver_id:20n,message_text:"Older test message "+n}});
 const recent=await ok(sitter,direct.GET,"GET",undefined,{userId:"10"});assert.equal(recent.messages.length,40);assert.ok(recent.before);
 const olderMessages=await ok(sitter,direct.GET,"GET",undefined,{userId:"10"},"?before="+recent.before);assert.equal(olderMessages.messages.length,3);
 assert.equal(new Set([...recent.messages,...olderMessages.messages].map(message=>message.id)).size,43);

 process.env.PAYHERE_SANDBOX="true";process.env.PAYHERE_MERCHANT_ID="test-merchant";process.env.PAYHERE_MERCHANT_SECRET="test-only-secret";process.env.APP_BASE_URL="http://localhost:3000";process.env.PAYHERE_NOTIFY_BASE_URL="https://callbacks.example.test";
 const gateway=await import("../modules/payments/payhere.service.js"),rules=await import("../modules/payments/payhere-rules.mjs");
 const payable=await prisma.booking.create({data:{owner_id:1n,sitter_id:1n,pet_id:1n,status:"confirmed",total_amount:"100.25"}});
 const billing={bookingId:String(payable.booking_id),phone:"0771234567",address:"Test road",city:"Test city",country:"Sri Lanka",amount:"0.01"};
 await assert.rejects(()=>gateway.initiate(2n,billing));
 await prisma.users.update({where:{user_id:10n},data:{last_name:""}});
 await assert.rejects(()=>gateway.initiate(1n,billing),/billing last name/);
 billing.first_name="Owner";billing.last_name=" Billing Name ";
 const attempt=await gateway.initiate(1n,billing);assert.equal(attempt.fields.last_name,"Billing Name");assert.equal((await prisma.users.findUnique({where:{user_id:10n}})).last_name,"");assert.equal(attempt.action,"https://sandbox.payhere.lk/pay/checkout");assert.equal(attempt.fields.amount,"100.25");assert.equal(attempt.fields.hash,rules.checkoutHash("test-merchant",attempt.fields.order_id,"100.25","test-only-secret"));
 assert.equal((await gateway.initiate(1n,billing)).fields.order_id,attempt.fields.order_id);
 const callback={merchant_id:"test-merchant",order_id:attempt.fields.order_id,payment_id:"test-payment-unique",payhere_amount:"100.25",payhere_currency:"LKR",status_code:"2",method:"VISA"};
 const sign=fields=>({...fields,md5sig:rules.md5(fields.merchant_id+fields.order_id+fields.payhere_amount+fields.payhere_currency+fields.status_code+rules.md5("test-only-secret"))});
 await assert.rejects(()=>gateway.notify({...callback,md5sig:"0".repeat(32)}));
 await assert.rejects(()=>gateway.notify(sign({...callback,payhere_amount:"1.00"})));
 process.env.PLATFORM_COMMISSION_BPS="500";
 await gateway.notify(sign(callback));await gateway.notify(sign(callback));await gateway.notify(sign({...callback,status_code:"-2"}));
 const saved=await prisma.payment.findUnique({where:{gateway_order_id:callback.order_id}});assert.equal(saved.status,"completed");assert.ok(saved.verified_at);assert.ok(saved.invoice_number);
 const savedEarning=await prisma.sitter_earning.findUnique({where:{payment_id:saved.payment_id}});
 assert.equal(String(savedEarning.gross_amount),"100.25");assert.equal(String(savedEarning.commission_amount),"5.01");assert.equal(String(savedEarning.sitter_amount),"95.24");assert.equal(savedEarning.commission_bps,500);
 assert.equal(await prisma.payment.count({where:{gateway_order_id:callback.order_id}}),1);assert.equal(await prisma.notification.count({where:{type:"payment"}}),1);
 assert.equal((await prisma.booking.findUnique({where:{booking_id:payable.booking_id}})).status,"confirmed");
 await assert.rejects(()=>gateway.initiate(1n,billing));
 await gateway.notify(sign({...callback,status_code:"-3"}));assert.equal((await prisma.payment.findUnique({where:{payment_id:saved.payment_id}})).status,"chargeback");

 const releaseBooking=await prisma.booking.create({data:{owner_id:1n,sitter_id:1n,pet_id:1n,status:"completed",completed_at:new Date(),total_amount:"5000.00"}});
 const releasePayment=await prisma.payment.create({data:{booking_id:releaseBooking.booking_id,amount:"5000.00",status:"completed",currency:"LKR",verified_at:new Date(),gateway_payment_id:"release-test-payment",gateway_order_id:"release-chargeback-order"}});
 const earning=await prisma.sitter_earning.create({data:{payment_id:releasePayment.payment_id,booking_id:releaseBooking.booking_id,sitter_id:1n,gross_amount:"5000.00",commission_bps:500,commission_amount:"250.00",sitter_amount:"4750.00",currency:"LKR"}});
 const beforeRelease=await finance.sitterFinance(1n);
 assert.equal(Number(beforeRelease.summary.pending),4750);
 assert.equal(Number(beforeRelease.summary.available),0);
 const adminBeforeRelease=await finance.adminFinance({sitterId:'1'});
 assert.equal(Number(adminBeforeRelease.summary.ownerPayments)>=5000,true);
 assert.equal(Number(adminBeforeRelease.summary.held)>=4750,true);
 assert.ok(adminBeforeRelease.earnings.some(row=>row.earning_id===String(earning.earning_id)));
 const crossOriginRelease=await scope.run(admin,()=>releaseRoute.POST(new Request('http://localhost/api/admin/earnings/'+earning.earning_id+'/release',{method:'POST',headers:{'content-type':'application/json',origin:'https://other.example'},body:'{}'}),{params:Promise.resolve({id:String(earning.earning_id)})}));
 assert.equal(crossOriginRelease.status,403);
 assert.equal((await call(owner,releaseRoute.POST,"POST",{}, {id:String(earning.earning_id)})).status,403);
 const releaseAttempts=await Promise.all([
  scope.run(admin,()=>releaseRoute.POST(new Request('http://localhost/api/admin/earnings/'+earning.earning_id+'/release',{method:'POST',headers:{'content-type':'application/json',origin:'http://localhost'},body:'{}'}),{params:Promise.resolve({id:String(earning.earning_id)})})),
  call(admin,releaseRoute.POST,"POST",{}, {id:String(earning.earning_id)}),
 ]);
 assert.deepEqual(releaseAttempts.map(response=>response.status).sort(),[200,409]);
 const released=await prisma.sitter_earning.findUnique({where:{earning_id:earning.earning_id}});
 assert.equal(released.status,"AVAILABLE");assert.ok(released.released_at);assert.equal(released.released_by,10n);
 const afterRelease=await finance.sitterFinance(1n);
 assert.equal(Number(afterRelease.summary.pending),0);
 assert.equal(Number(afterRelease.summary.available),4750);
 assert.equal((await prisma.payment.findUnique({where:{payment_id:releasePayment.payment_id}})).status,"completed");
 assert.equal(await prisma.finance_audit.count({where:{entity_type:"sitter_earning",entity_id:earning.earning_id,action:"SITTER_EARNINGS_RELEASED"}}),1);
 process.env.BANK_ACCOUNT_ENCRYPTION_KEY=Buffer.alloc(32,7).toString("base64");
 assert.equal((await ok(otherSitter,bankAccountRoute.GET)).bankAccount,null);
 const bankAccount=(await ok(sitter,bankAccountRoute.PUT,"PUT",{accountHolderName:"Sitter A",bankName:"Test Bank",branchName:"Main",accountNumber:"12345678"})).bankAccount;
 assert.equal(bankAccount.accountNumberMasked,"•••• 5678");
 assert.equal(JSON.stringify(bankAccount).includes("12345678"),false);
 const encryptedBankAccount=await prisma.sitter_bank_account.findUnique({where:{sitter_id:1n}});
 assert.notEqual(encryptedBankAccount.account_number_ciphertext,"12345678");
 const {decryptBankAccountNumber}=await import('../modules/finance/bank-account-crypto.mjs');
 const originalTestBankKey=process.env.BANK_ACCOUNT_ENCRYPTION_KEY;
 assert.equal(decryptBankAccountNumber(encryptedBankAccount.account_number_ciphertext),'12345678');
 process.env.BANK_ACCOUNT_ENCRYPTION_KEY=Buffer.alloc(32,8).toString('base64');
 assert.throws(()=>decryptBankAccountNumber(encryptedBankAccount.account_number_ciphertext));
 process.env.BANK_ACCOUNT_ENCRYPTION_KEY=originalTestBankKey;
 assert.equal(decryptBankAccountNumber(encryptedBankAccount.account_number_ciphertext),'12345678');
 const firstPayoutKey="11111111-1111-4111-8111-111111111111";
 const competingKey="55555555-5555-4555-8555-555555555555";
 const payoutCompetition=await Promise.all([
  call(sitter,payoutRequestRoute.POST,"POST",{amount:"3000.00",bankAccountId:bankAccount.bankAccountId,idempotencyKey:firstPayoutKey}),
  call(sitter,payoutRequestRoute.POST,"POST",{amount:"3000.00",bankAccountId:bankAccount.bankAccountId,idempotencyKey:competingKey}),
 ]);
 assert.deepEqual(payoutCompetition.map(row=>row.status).sort(),[201,409],"distinct concurrent keys must not over-reserve");
 const accepted=await payoutCompetition.find(row=>row.status===201).json();
 const requestedPayout=accepted.payout;
 const acceptedKey=(await prisma.sitter_payout.findUnique({where:{payout_id:BigInt(requestedPayout.payout_id)},select:{idempotency_key:true}})).idempotency_key;
 assert.equal(await prisma.sitter_payout.count({where:{sitter_id:1n,status:'REQUESTED'}}),1);
 const reservedAllocations=await prisma.sitter_payout_allocation.findMany({where:{payout_id:BigInt(requestedPayout.payout_id)}});
 assert.equal(reservedAllocations.reduce((total,row)=>total+Number(row.amount),0),3000);
 const afterRequest=await finance.sitterFinance(1n);
 assert.equal(Number(afterRequest.summary.available),1750);
 assert.equal(Number(afterRequest.summary.reserved),3000);
 assert.equal(requestedPayout.amount,"3000");
 assert.equal(requestedPayout.allocations.length,1);
 const repeatedPayoutRequests=await Promise.all([
  call(sitter,payoutRequestRoute.POST,"POST",{amount:"3000.00",bankAccountId:bankAccount.bankAccountId,idempotencyKey:acceptedKey}),
  call(sitter,payoutRequestRoute.POST,"POST",{amount:"3000.00",bankAccountId:bankAccount.bankAccountId,idempotencyKey:acceptedKey}),
 ]);
 const repeatedPayouts=await Promise.all(repeatedPayoutRequests.map(async response=>{assert.equal(response.status,201);return (await response.json()).payout;}));
 assert.deepEqual(repeatedPayouts.map(row=>row.payout_id),[requestedPayout.payout_id,requestedPayout.payout_id]);
 assert.equal((await call(sitter,payoutRequestRoute.POST,"POST",{amount:"3100.00",bankAccountId:bankAccount.bankAccountId,idempotencyKey:acceptedKey})).status,409);
 assert.equal(Number((await ok(sitter,sitterEarningsRoute.GET)).summary.available),1750);
 const changedBank=(await ok(sitter,bankAccountRoute.PUT,"PUT",{accountHolderName:"Sitter A",bankName:"New Bank",branchName:"New Branch",accountNumber:"87654321"})).bankAccount;
 assert.equal(changedBank.accountLast4,"4321");
 const revealed=(await ok(admin,payoutRevealRoute.POST,"POST",{}, {id:requestedPayout.payout_id})).bankDetails;
 assert.equal(revealed.accountNumber,"12345678","a payout must retain the bank details snapshotted at request time");
 assert.equal(await prisma.finance_audit.count({where:{entity_type:"sitter_payout",entity_id:BigInt(requestedPayout.payout_id),action:"PAYOUT_BANK_DETAILS_REVEALED"}}),1);
 assert.equal((await call(owner,payoutRevealRoute.POST,"POST",{}, {id:requestedPayout.payout_id})).status,403);
 assert.equal((await ok(admin,payoutUpdateRoute.PATCH,"PATCH",{status:"REJECTED",notes:"Test rejection"}, {id:requestedPayout.payout_id})).payout.status,"REJECTED");
 assert.equal(Number((await ok(sitter,sitterEarningsRoute.GET)).summary.available),4750,"rejection must restore the reserved balance");
 const withinBalance=await Promise.all([
  call(sitter,payoutRequestRoute.POST,"POST",{amount:"1000.00",bankAccountId:changedBank.bankAccountId,idempotencyKey:"66666666-6666-4666-8666-666666666666"}),
  call(sitter,payoutRequestRoute.POST,"POST",{amount:"1000.00",bankAccountId:changedBank.bankAccountId,idempotencyKey:"77777777-7777-4777-8777-777777777777"}),
 ]);
 assert.deepEqual(withinBalance.map(row=>row.status),[201,201]);
 const smallPayouts=await Promise.all(withinBalance.map(row=>row.json()));
 assert.equal(Number((await finance.sitterFinance(1n)).summary.reserved),2000);
 for (const row of smallPayouts) await ok(admin,payoutUpdateRoute.PATCH,"PATCH",{status:"REJECTED",notes:"Concurrent balance test"},{id:row.payout.payout_id});
 assert.equal(Number((await finance.sitterFinance(1n)).summary.available),4750);
 const paidPayout=(await ok(sitter,payoutRequestRoute.POST,"POST",{amount:"3000.00",bankAccountId:changedBank.bankAccountId,idempotencyKey:"22222222-2222-4222-8222-222222222222"})).payout;
 await ok(admin,payoutUpdateRoute.PATCH,"PATCH",{status:"PROCESSING"}, {id:paidPayout.payout_id});
 const bankTransferDate=new Date().toISOString().slice(0,10);
 const completionAttempts=await Promise.all([
  call(admin,payoutUpdateRoute.PATCH,"PATCH",{status:"COMPLETED",bankReference:"BANK-TEST-1",transferDate:bankTransferDate}, {id:paidPayout.payout_id}),
  call(admin,payoutUpdateRoute.PATCH,"PATCH",{status:"COMPLETED",bankReference:"BANK-TEST-1",transferDate:bankTransferDate}, {id:paidPayout.payout_id}),
 ]);
 assert.deepEqual(completionAttempts.map(row=>row.status).sort(),[200,409]);
 const afterTransfer=await finance.sitterFinance(1n);
 assert.equal(Number(afterTransfer.summary.available),1750);
 assert.equal(Number(afterTransfer.summary.reserved),0);
 assert.equal(Number(afterTransfer.summary.paidOut),3000);
 const adminAfterTransfer=await finance.adminFinance({sitterId:'1'});
 assert.equal(Number(adminAfterTransfer.summary.available),Number(afterTransfer.summary.available));
 assert.equal(Number(adminAfterTransfer.summary.reserved),Number(afterTransfer.summary.reserved));
 assert.equal(Number(adminAfterTransfer.summary.completedPayouts),Number(afterTransfer.summary.paidOut));
 assert.equal((await prisma.sitter_earning.findUnique({where:{earning_id:earning.earning_id}})).status,"AVAILABLE","a partial payout must not mark the earning fully paid");
 const secondReleaseBooking=await prisma.booking.create({data:{owner_id:1n,sitter_id:1n,pet_id:1n,status:"completed",completed_at:new Date(),total_amount:"5000.00"}});
 const secondReleasePayment=await prisma.payment.create({data:{booking_id:secondReleaseBooking.booking_id,amount:"5000.00",status:"completed",currency:"LKR",verified_at:new Date(),gateway_payment_id:"second-release-test-payment",gateway_order_id:"second-release-chargeback-order"}});
 const secondEarning=await prisma.sitter_earning.create({data:{payment_id:secondReleasePayment.payment_id,booking_id:secondReleaseBooking.booking_id,sitter_id:1n,gross_amount:"5000.00",commission_bps:500,commission_amount:"250.00",sitter_amount:"4750.00",currency:"LKR"}});
 await ok(admin,releaseRoute.POST,"POST",{}, {id:String(secondEarning.earning_id)});
 const spanningPayout=(await ok(sitter,payoutRequestRoute.POST,"POST",{amount:"2000.00",bankAccountId:changedBank.bankAccountId,idempotencyKey:"33333333-3333-4333-8333-333333333333"})).payout;
 assert.equal(spanningPayout.allocations.length,2);
 assert.deepEqual(spanningPayout.allocations.map(item=>Number(item.amount)),[1750,250]);
 const financeSummary=(await ok(sitter,sitterEarningsRoute.GET)).summary;
 assert.equal(Number(financeSummary.reserved),2000);
 assert.equal(Number(financeSummary.available),4500);
 const refund=await finance.approveRefund(10n,{paymentId:String(releasePayment.payment_id),amount:"100.00",reason:"Payout reconciliation test"});
 assert.equal((await prisma.sitter_payout.findUnique({where:{payout_id:BigInt(spanningPayout.payout_id)}})).status,"CANCELLED","a not-yet-processing request must be cancelled when its earning enters refund review");
 assert.equal(Number((await ok(sitter,sitterEarningsRoute.GET)).summary.available),4750);
 await finance.failRefund(10n,String(refund.refund_id),"PayHere refund was not sent");
 const processingPayout=(await ok(sitter,payoutRequestRoute.POST,"POST",{amount:"4000.00",bankAccountId:changedBank.bankAccountId,idempotencyKey:"44444444-4444-4444-8444-444444444444"})).payout;
 await ok(admin,payoutUpdateRoute.PATCH,"PATCH",{status:"PROCESSING"}, {id:processingPayout.payout_id});
 const activeRefund=await finance.approveRefund(10n,{paymentId:String(releasePayment.payment_id),amount:"100.00",reason:"Flag active bank transfer"});
 assert.equal((await prisma.sitter_payout.findUnique({where:{payout_id:BigInt(processingPayout.payout_id)}})).review_required,true);
 assert.equal((await call(admin,payoutUpdateRoute.PATCH,"PATCH",{status:"COMPLETED",bankReference:"BANK-TEST-2",transferDate:bankTransferDate},{id:processingPayout.payout_id})).status,409);
 await finance.failRefund(10n,String(activeRefund.refund_id),"PayHere refund was not sent");
 await ok(admin,payoutReviewRoute.POST,"POST",{notes:"Refund failed and eligible balance was restored"},{id:processingPayout.payout_id});
 const callbackChargeback={merchant_id:"test-merchant",order_id:"release-chargeback-order",payment_id:"release-test-payment",payhere_amount:"5000.00",payhere_currency:"LKR",status_code:"-3"};
 await gateway.notify(sign(callbackChargeback));
 assert.equal((await prisma.sitter_payout.findUnique({where:{payout_id:BigInt(processingPayout.payout_id)}})).review_required,true,"a chargeback must flag in-flight payouts");
 assert.equal((await call(admin,payoutUpdateRoute.PATCH,"PATCH",{status:"COMPLETED",bankReference:"BANK-TEST-3",transferDate:bankTransferDate},{id:processingPayout.payout_id})).status,409);
 assert.equal(Number((await finance.financeOverview()).payoutRecovery),3000,"completed transfers remain historical and surface as recovery liabilities after a chargeback");
 const incompleteBooking=await prisma.booking.create({data:{owner_id:1n,sitter_id:1n,pet_id:1n,status:"in_progress",total_amount:"100.00"}});
 const incompletePayment=await prisma.payment.create({data:{booking_id:incompleteBooking.booking_id,amount:"100.00",status:"completed",currency:"LKR",verified_at:new Date(),gateway_payment_id:"incomplete-release-test"}});
 const incompleteEarning=await prisma.sitter_earning.create({data:{payment_id:incompletePayment.payment_id,booking_id:incompleteBooking.booking_id,sitter_id:1n,gross_amount:"100.00",commission_bps:500,commission_amount:"5.00",sitter_amount:"95.00",currency:"LKR"}});
 assert.equal((await call(admin,releaseRoute.POST,"POST",{}, {id:String(incompleteEarning.earning_id)})).status,409);
 assert.equal((await prisma.sitter_earning.findUnique({where:{earning_id:incompleteEarning.earning_id}})).status,"PENDING");

 // New requests use actual saved sitter acceptance rules, not client eligibility flags.
 await prisma.pet_sitter.update({where:{sitter_id:1n},data:{pet_preferences:JSON.stringify({species:["dog"],maxWeight:20})}});
 const selection={...fixtureDraft("2027-08-01"),endDate:"2027-08-04",petIds:["1"],schedules:{"2":{date:"2027-08-01",time:"10:00",duration:60}}};
 const restricted=await prepare(selection),beforeCount=await prisma.booking.count();
 const blockedQuote=await call(owner,quotes.POST,"POST",{draftId:restricted});assert.equal(blockedQuote.status,409);assert.equal((await blockedQuote.json()).fields.pets[0].reasonCode,"WEIGHT_LIMIT");
 assert.equal((await call(owner,create.POST,"POST",{draftId:restricted,isEligible:true})).status,409);assert.equal(await prisma.booking.count(),beforeCount);
 await prisma.pet_sitter.update({where:{sitter_id:1n},data:{pet_preferences:JSON.stringify({species:["cat"]})}});
 const incompatible=await call(owner,quotes.POST,"POST",{draftId:restricted});assert.equal((await incompatible.json()).fields.pets[0].reasonCode,"SPECIES_UNSUPPORTED");
 await prisma.pet_sitter.update({where:{sitter_id:1n},data:{pet_preferences:JSON.stringify({species:["dog"],minAge:5})}});
 assert.equal((await (await call(owner,quotes.POST,"POST",{draftId:restricted})).json()).fields.pets[0].reasonCode,"AGE_LIMIT");
 await prisma.pet_sitter.update({where:{sitter_id:1n},data:{pet_preferences:JSON.stringify({species:["dog"],excludedBreeds:["Golden Retriever"]})}});
 assert.equal((await (await call(owner,quotes.POST,"POST",{draftId:restricted})).json()).fields.pets[0].reasonCode,"BREED_EXCLUDED");
 await prisma.pet_sitter.update({where:{sitter_id:1n},data:{pet_preferences:null}});
 assert.equal((await call(owner,quotes.POST,"POST",{draftId:restricted})).status,200);
 await prisma.pet_sitter.update({where:{sitter_id:1n},data:{pet_preferences:JSON.stringify({species:["dog"]})}});
 const catalog=await service.options("1");assert.equal(catalog.services.find(s=>s.id==="3").bookable,false);assert.match(catalog.services.find(s=>s.id==="3").reason,/doesn't provide/);assert.doesNotThrow(()=>JSON.stringify(catalog));
 await prisma.pet.update({where:{pet_id:2n},data:{species:"Cat"}});
 const catDraft=await prepare({...selection,petIds:["2"]});
 const catQuote=await call(owner,quotes.POST,"POST",{draftId:catDraft});assert.equal((await catQuote.json()).fields.pets[0].reasonMessage,"This sitter doesn't accept cats.");
 const {evaluatePet,readPetPolicy}=await import("../lib/booking-eligibility.ts");
 assert.equal(evaluatePet({species:"Dog"},{species:["dog"],maxWeight:30}).reasonCode,"WEIGHT_MISSING");
 assert.equal(evaluatePet({species:"Dog"},{species:["dog"],minAge:1}).reasonCode,"AGE_MISSING");
 assert.equal(evaluatePet({species:null},{species:["dog"]}).reasonCode,"SPECIES_MISSING");assert.equal(readPetPolicy("unstructured preferences"),null);
 const validAgain=await ok(owner,quotes.POST,"POST",{draftId:restricted});assert.ok(validAgain.total);
 const pendingEligibility=(await ok(owner,create.POST,"POST",{draftId:restricted})).bookingId;
 await prisma.pet_sitter_service.update({where:{sitter_id_service_type_id:{sitter_id:1n,service_type_id:2n}},data:{is_active:false}});
 assert.equal((await call(sitter,decision.PATCH,"PATCH",{status:"confirmed"},{id:pendingEligibility})).status,409);
 assert.equal((await call(owner,create.POST,"POST",{draftId:await prepare(selection)})).status,409);
 const settings=await import("../app/api/sitter/pet-preferences/route.js");
 assert.equal((await call(owner,settings.PUT,"PUT",{species:["dog"]})).status,401);
 assert.equal((await call(sitter,settings.PUT,"PUT",{species:["dog"],minAge:10,maxAge:2})).status,400);
 assert.deepEqual((await ok(sitter,settings.PUT,"PUT",{species:["dog","cat"]})).policy.species,["dog","cat"]);

 for (const target of [100, 1000, 5000]) {
  const start=target===100?1:target===1000?101:1001;
  await db.exec(`INSERT INTO booking(booking_id,owner_id,sitter_id,pet_id,status,completed_at,total_amount) SELECT 100000+n,1,1,1,'completed',NOW(),5000 FROM generate_series(${start},${target}) AS n;
    INSERT INTO payment(payment_id,booking_id,amount,status,currency,verified_at,gateway_payment_id) SELECT 200000+n,100000+n,5000,'completed','LKR',NOW(),'benchmark-'||n FROM generate_series(${start},${target}) AS n;
    INSERT INTO sitter_earning(payment_id,booking_id,sitter_id,gross_amount,commission_bps,commission_amount,sitter_amount,currency,status,released_at) SELECT 200000+n,100000+n,1,5000,500,250,4750,'LKR','AVAILABLE',NOW() FROM generate_series(${start},${target}) AS n;`);
  const measure=async fn=>{const started=performance.now();const value=await fn();return {ms:Math.round(performance.now()-started),value};};
  const sitterTiming=await measure(()=>finance.sitterFinance(1n));
  const adminTiming=await measure(()=>finance.adminFinance({page:'1'}));
  const olderTiming=await measure(()=>finance.adminFinance({page:String(Math.ceil(target/50))}));
  const searchTiming=await measure(()=>finance.adminFinance({search:'benchmark-'+target,page:'1'}));
  assert.ok(sitterTiming.value.summary.available>0);
  assert.ok(adminTiming.value.pagination.counts.earnings>=target);
  assert.ok(olderTiming.value.earnings.length>0);
  assert.ok(searchTiming.value.earnings.some(row=>row.payment.gateway_payment_id==='benchmark-'+target));
  const requestTiming=await measure(()=>finance.requestPayout(1n,20n,{amount:'1.00',bankAccountId:changedBank.bankAccountId,idempotencyKey:`${String(target).padStart(8,'0')}-0000-4000-8000-000000000001`}));
  await finance.updatePayout(10n,requestTiming.value.payout_id,{status:'REJECTED',notes:'Disposable performance test'});
  console.log(`finance performance ${target} earnings: sitter=${sitterTiming.ms}ms admin=${adminTiming.ms}ms olderPage=${olderTiming.ms}ms search=${searchTiming.ms}ms payout=${requestTiming.ms}ms`);
 }

 // Deleting an account anonymizes its identity while preserving valid published ratings.
 const reviewBooking=await prisma.booking.findFirst({where:{owner_id:1n,sitter_id:1n,status:"completed"},select:{booking_id:true}});
 assert.ok(reviewBooking,"fixture includes a completed owner/sitter booking");
 const retainedReview=await prisma.review_entry.create({data:{booking_id:reviewBooking.booking_id,reviewer_user_id:10n,recipient_user_id:20n,sitter_id:1n,direction:"OWNER_TO_SITTER",status:"PUBLISHED",overall_rating:4,would_recommend:true,comment:"Care was safe and reliable.",publish_at:new Date(),published_at:new Date(),ratings:{create:[{category:"PET_CARE_QUALITY",score:4}]}}});
 const privateReview=await prisma.review_entry.create({data:{booking_id:reviewBooking.booking_id,reviewer_user_id:20n,recipient_user_id:10n,sitter_id:1n,direction:"SITTER_TO_OWNER",status:"PUBLISHED",overall_rating:4,comment:"Owner shared accurate care notes.",publish_at:new Date(),published_at:new Date()}});
 const retainedResponse=await prisma.review_response.create({data:{review_id:privateReview.review_id,author_user_id:10n,content:"Thank you for the thoughtful feedback.",editable_until:new Date(Date.now()+86400000)}});
 const retainedReport=await prisma.review_report.create({data:{review_id:privateReview.review_id,response_id:retainedResponse.response_id,target:"RESPONSE",reporter_user_id:20n,reason:"OTHER",details:"Synthetic retained moderation record."}});
 await prisma.message.create({data:{sender_id:10n,receiver_id:20n,message_text:"private phone 555-0100"}});
 const ratingBeforeDeletion=await reviewSystem.getPublicSitterReviewData("1",{limit:50});
 const sessionBeforeDeletion=await prisma.users.findUnique({where:{user_id:10n},select:{session_version:true}});
 await prisma.emailVerificationToken.create({data:{userId:10n,tokenHash:"deletion-test-email-token",expiresAt:new Date(Date.now()+60000)}});
 await prisma.passwordResetToken.create({data:{userId:10n,tokenHash:"deletion-test-reset-token",expiresAt:new Date(Date.now()+60000)}});
 await prisma.blog_post.create({data:{author_user_id:10n,title:"Deletion test",content:"Private identifying blog content"}});
 assert.equal(await adminUsers.deleteAdminUser(10n),true);
 const deletedOwner=await prisma.users.findUnique({where:{user_id:10n},select:{first_name:true,last_name:true,email:true,phone_number:true,password_hash:true,account_status:true,session_version:true}});
 assert.deepEqual({first_name:deletedOwner.first_name,last_name:deletedOwner.last_name,phone_number:deletedOwner.phone_number,account_status:deletedOwner.account_status},{first_name:"Deleted",last_name:"User",phone_number:null,account_status:"deleted"});
 assert.equal(deletedOwner.email,"deleted-10@deleted.invalid");
 assert.notEqual(deletedOwner.password_hash,"unused");
 assert.equal(deletedOwner.session_version,sessionBeforeDeletion.session_version+1);
 const scrubbedProfile=await prisma.pet_owner.findUnique({where:{owner_id:1n},select:{address:true,city:true,emergency_contact:true}});
 assert.deepEqual(scrubbedProfile,{address:null,city:null,emergency_contact:null});
 const scrubbedPet=await prisma.pet.findUnique({where:{pet_id:1n},select:{pet_name:true,medical_notes:true,photo:true}});
 assert.deepEqual(scrubbedPet,{pet_name:"Deleted pet",medical_notes:null,photo:null});
 assert.equal((await prisma.message.findFirst({where:{sender_id:10n},select:{message_text:true}})).message_text,"Message content removed after account deletion.");
 assert.equal(await prisma.emailVerificationToken.count({where:{userId:10n}}),0);
 assert.equal(await prisma.passwordResetToken.count({where:{userId:10n}}),0);
 assert.equal(await prisma.blog_post.count({where:{author_user_id:10n}}),0);
 assert.ok(await prisma.review_entry.findUnique({where:{review_id:retainedReview.review_id}}),"review record remains linked to the anonymized identity");
 assert.equal((await prisma.review_response.findUnique({where:{response_id:retainedResponse.response_id}})).author_user_id,10n,"responses remain available for moderation history");
 assert.equal((await prisma.review_report.findUnique({where:{report_id:retainedReport.report_id}})).reporter_user_id,20n,"moderation reports remain retained");
 const ratingAfterDeletion=await reviewSystem.getPublicSitterReviewData("1",{limit:50});
 assert.equal(ratingAfterDeletion.totalReviews,ratingBeforeDeletion.totalReviews);
 assert.equal(ratingAfterDeletion.averageRating,ratingBeforeDeletion.averageRating);
 assert.ok(ratingAfterDeletion.reviews.some((row)=>row.id===String(retainedReview.review_id)&&row.reviewer==="Deleted User"));
 assert.equal(await adminUsers.deleteAdminUser(10n),false,"repeated deletion is idempotent");

});
