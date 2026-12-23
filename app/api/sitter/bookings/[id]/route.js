import { getCurrentSitter } from "../../../../../modules/sitter/sitter.service";
import { formatBooking,getSitterBooking,updateSitterBookingStatus } from "../../../../../modules/bookings/booking.service";
import { BookingError } from "../../../../../modules/bookings/booking-rules.mjs";
import { endpoint,input,json } from "../../../../../modules/bookings/booking-http";
import { getPriorOwnerReviewsForSitterBooking } from "../../../../../modules/reviews/review-system.service.js";
async function sitter() {
  const user=await getCurrentSitter();if(!user)throw new BookingError("Sitter access is required.",401);return user;
}
export const GET=endpoint(async (_,context)=>{
  const user=await sitter(),booking=await getSitterBooking(user.sitter_id,(await context.params).id);
  if(!booking)throw new BookingError("Booking not found.",404);
  const bookingId=(await context.params).id;
  const previousOwnerReviews = process.env.REVIEW_SYSTEM_ENABLED === "false"
    ? []
    : await getPriorOwnerReviewsForSitterBooking(user.sitter_id, bookingId);
  return json({booking:formatBooking(booking),previousOwnerReviews});
});
export const PATCH=endpoint(async (request,context)=>{
  const user=await sitter(),body=await input(request);
  return json(await updateSitterBookingStatus(user.sitter_id,(await context.params).id,body.status,body.reason??""));
});
