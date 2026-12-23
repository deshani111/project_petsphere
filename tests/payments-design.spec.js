import {test,expect} from '@playwright/test';

test('chargeback payments are labelled and can be filtered',async({page})=>{
 await page.route('**/api/owner/payments**',route=>{const params=new URL(route.request().url()).searchParams;const all=[
  {id:'1',bookingId:'22',date:'2026-11-21T08:00:00Z',description:'Boarding',method:'PayHere Sandbox',reference:'TEST-CHARGEBACK',amount:'5000.00',status:'chargeback',invoice:null},
  {id:'2',bookingId:'23',date:'2026-11-21T08:00:00Z',description:'Walking',method:'PayHere Sandbox',reference:'TEST-PAID',amount:'4000.00',status:'completed',invoice:'INV-PAID'}
 ];const payments=params.get('status')==='Chargeback'?[all[0]]:all;return route.fulfill({json:{payments,pagination:{page:1,pageSize:6,total:payments.length,pages:1},statusCounts:{total:2,paid:1,pending:0,refunded:0,chargebacks:1},summary:{paidAmount:4000,pendingAmount:0,refundedAmount:0,chargebackAmount:5000}}})});
 await page.goto('/design-preview/payments');
 await expect(page.getByText('Chargeback',{exact:true}).last()).toBeVisible();
 await page.getByRole('button',{name:/Chargebacks:/}).click();
 await expect(page.locator('tbody tr')).toHaveCount(1);
 await expect(page.getByRole('link',{name:'View booking'})).toBeVisible();
 await expect(page.getByText('Boarding',{exact:true})).toBeVisible();
});

test('chargeback return is a terminal payment result',async({page})=>{
 let requests=0;
  await page.route('**/api/owner/payments**',route=>{
  requests++;
  return route.fulfill({json:{payments:[{order:'TEST-ORDER',status:'chargeback',invoice:null,bookingId:'22'}]}});
 });
 await page.goto('/design-preview/payments/result?order=TEST-ORDER');
 await expect(page.getByRole('heading',{name:'Payment chargeback'})).toBeVisible();
 await expect(page.getByText(/reversed by the payment provider/)).toBeVisible();
 await expect(page.getByRole('link',{name:'View booking'})).toHaveAttribute('href','/owner/bookings/22');
 await expect(page.getByRole('link',{name:'Back to checkout'})).toHaveCount(0);
 await page.waitForTimeout(200);
 const settledRequests=requests;
 await page.waitForTimeout(3200);
 expect(requests).toBe(settledRequests);
});
test('pending and failed payment result states give a way forward',async({page})=>{
 await page.route('**/api/owner/payments**',route=>route.fulfill({json:{payments:[
  {order:'PENDING-ORDER',status:'pending',invoice:null,bookingId:'22'},
  {order:'FAILED-ORDER',status:'failed',invoice:null,bookingId:'23'},
 ]}}));
 await page.goto('/design-preview/payments/result?order=PENDING-ORDER');
 await expect(page.getByRole('heading',{name:'Payment confirmation pending'})).toBeVisible();
 await expect(page.getByRole('link',{name:'Payment history'})).toBeVisible();
 await page.goto('/design-preview/payments/result?order=FAILED-ORDER');
 await expect(page.getByRole('heading',{name:'Payment failed'})).toBeVisible();
 await expect(page.getByRole('link',{name:'View booking'})).toHaveAttribute('href','/owner/bookings/23');
});
test('payment history and invoice support real API data, filtering, and narrow layouts',async({page})=>{
 await page.route('**/api/owner/payments**',r=>{const search=new URL(r.request().url()).searchParams.get('search');const all=[{id:'1',bookingId:'22',date:'2026-11-21T08:00:00Z',description:'Boarding and Grooming · Booking #22',method:'VISA',reference:'TEST-REFERENCE',amount:'31500.00',status:'completed',invoice:'INV-TEST'},{id:'2',bookingId:'23',date:'2026-11-21T08:00:00Z',description:'Walking · Booking #23',method:'PayHere Sandbox',reference:'Awaiting gateway',amount:'4000',status:'failed',invoice:null}];const payments=search==='Walking'?[all[1]]:all;return r.fulfill({json:{payments,pagination:{page:1,pageSize:6,total:payments.length,pages:1},statusCounts:{total:2,paid:1,pending:0,refunded:0,chargebacks:0},summary:{paidAmount:31500,pendingAmount:0,refundedAmount:0,chargebackAmount:0}}})});
 await page.goto('/design-preview/payments');await expect(page.getByRole('heading',{name:'Payment history',exact:true})).toBeVisible();
 await expect(page.getByRole('link',{name:'View invoice'})).toBeVisible();
 await page.getByRole('textbox',{name:'Search payments'}).fill('Walking');await page.waitForResponse(response=>new URL(response.url()).searchParams.get('search')==='Walking');await expect(page.getByRole('link',{name:'View invoice'})).not.toBeVisible();
 await page.getByRole('textbox',{name:'Search payments'}).fill('');await page.setViewportSize({width:1440,height:1000});await page.screenshot({path:'test-results/payment-history-desktop.png',fullPage:true});
 await page.setViewportSize({width:390,height:844});expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.setViewportSize({width:1440,height:1000});
 await expect(page.getByRole('link',{name:'View invoice'})).toHaveAttribute('href','/owner/payments/INV-TEST');
 await page.route('**/api/owner/payments/invoice?*',r=>r.fulfill({json:{invoice:{id:'INV-TEST',status:'Paid',issuedOn:'21 Nov 2026, 13:30',customer:{name:'Test Owner',address:['Test billing address','Colombo']},serviceProvider:{name:'Demo Sitter',initials:'DS',role:'Booking #22'},lines:[{description:'Boarding',pet:'Cooper, Luna',quantity:'3 nights',unitPrice:'Rs. 8500.00',total:'Rs. 25500.00'},{description:'Grooming',pet:'Cooper, Luna',quantity:'1 session × 2 pets',unitPrice:'Rs. 3000.00',total:'Rs. 6000.00'}],totals:{subtotal:'Rs. 31500.00',platformFee:'Not separately saved',tax:'Not separately saved',total:'Rs. 31500.00'},payment:{method:'VISA',reference:'TEST-REFERENCE'}}}}));
 await page.goto('/design-preview/payments/INV-TEST');await expect(page.getByRole('heading',{name:'INV-TEST',exact:true})).toBeVisible();await expect(page.getByText('TEST-REFERENCE',{exact:true})).toBeVisible();await expect(page.getByText('Grooming',{exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.setViewportSize({width:1440,height:1100});await page.screenshot({path:'test-results/invoice-desktop.png',fullPage:true});await page.emulateMedia({media:'print'});await expect(page.getByRole('button',{name:'Save as PDF',exact:true})).not.toBeVisible();await expect(page.getByRole('heading',{name:'INV-TEST',exact:true})).toBeVisible();
});
