import { endpoint, input, json } from '../../../../../modules/bookings/booking-http';
import { BookingError } from '../../../../../modules/bookings/booking-rules.mjs';
import { getCurrentSitter } from '../../../../../modules/sitter/sitter.service';
import { requestPayout } from '../../../../../modules/finance/finance.service';

export const POST = endpoint(async request => {
  const sitter = await getCurrentSitter();
  if (!sitter) throw new BookingError('Sitter access is required.', 403);
  return json({ payout: await requestPayout(sitter.sitter_id, sitter.user_id, await input(request)) }, 201);
});
