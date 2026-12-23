import { endpoint, input, json } from '../../../../../../modules/bookings/booking-http';
import { BookingError } from '../../../../../../modules/bookings/booking-rules.mjs';
import { getCurrentAdmin } from '../../../../../../modules/admin/admin.service';
import { revealPayoutBankDetails } from '../../../../../../modules/finance/finance.service';

export const POST = endpoint(async (request, context) => {
  const admin = await getCurrentAdmin();
  if (!admin) throw new BookingError('Admin access is required.', 403);
  await input(request);
  return json({ bankDetails: await revealPayoutBankDetails(BigInt(admin.id), (await context.params).id) });
});
