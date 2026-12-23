import {endpoint,input,json,owner} from '../../../../../modules/bookings/booking-http';
import {initiate} from '../../../../../modules/payments/payhere.service';
export const POST=endpoint(async request=>{
 console.info('[payhere] initiate request received');
 const ownerId=await owner();
 console.info('[payhere] owner resolved', { ownerId: String(ownerId) });
 return json(await initiate(ownerId,await input(request)));
});
