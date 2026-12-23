import { endpoint, json } from '../../../../modules/bookings/booking-http';
import { BookingError } from '../../../../modules/bookings/booking-rules.mjs';
import { getCurrentAdmin } from '../../../../modules/admin/admin.service';
import { adminPayouts } from '../../../../modules/finance/finance.service';
export const GET = endpoint(async request => {
  if (!await getCurrentAdmin()) throw new BookingError('Admin access is required.', 403);
  return json(await adminPayouts(new URL(request.url).searchParams.get('status')));
});
