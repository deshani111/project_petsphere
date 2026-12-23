import { endpoint, input, json } from '../../../../../modules/bookings/booking-http';
import { BookingError } from '../../../../../modules/bookings/booking-rules.mjs';
import { getCurrentSitter } from '../../../../../modules/sitter/sitter.service';
import { getSitterBankAccount, saveSitterBankAccount } from '../../../../../modules/finance/finance.service';

export const GET = endpoint(async () => {
  const sitter = await getCurrentSitter();
  if (!sitter) throw new BookingError('Sitter access is required.', 403);
  return json({ bankAccount: await getSitterBankAccount(sitter.sitter_id) });
});

export const PUT = endpoint(async request => {
  const sitter = await getCurrentSitter();
  if (!sitter) throw new BookingError('Sitter access is required.', 403);
  return json({ bankAccount: await saveSitterBankAccount(sitter.sitter_id, await input(request)) });
});
