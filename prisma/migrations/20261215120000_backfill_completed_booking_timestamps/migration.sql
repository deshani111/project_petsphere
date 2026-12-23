-- Older completed bookings predate booking.completed_at. Use their best
-- available completion date so recent ones can enter the review window.
UPDATE booking
SET completed_at = COALESCE(end_date, start_date, booking_date, created_at)
WHERE status = 'completed'
  AND completed_at IS NULL
  AND COALESCE(end_date, start_date, booking_date, created_at) IS NOT NULL;
