"use client";

import { CalendarDays, Heart, Home } from "lucide-react";
import { usePathname } from "next/navigation";
import { BookingStepLink, useBooking } from "./booking-context";
import { bookingDate, bookingTime } from "../../../../../../lib/booking-display";
import { serviceDateMode } from "../../../../../../modules/bookings/booking-rules.mjs";

export const currency = (value: string) =>
  "Rs. " +
  Number(value).toLocaleString("en-LK", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

export default function BookingSummary() {
  const {
    draft,
    services,
    pets,
    sitter,
    price,
    quoting,
    quoteError,
    submit,
    submitting,
  } = useBooking();
  const path = usePathname();
  const selectedServices = services.filter(
    (service) =>
      service.bookable && draft.serviceIds.includes(service.id)
  );
  const selectedPets = pets.filter(
    (pet) =>
      pet.eligibility.eligible &&
      draft.petIds.includes(String(pet.pet_id))
  );

  return (
    <aside className="booking-summary w-full min-w-0 self-start rounded-[16px] border border-[#ead8d5] bg-white md:sticky md:top-6">
      <div className="border-b border-[#f0e3e1] px-5 pb-5 pt-5"><h2 className="text-[19px] font-bold text-[#30272a]">Booking summary</h2><p className="mt-1 text-[13px] text-[#74696a]">{sitter.name}</p></div>
      <div className="p-5">

      <div className="mb-4 flex min-h-[84px] items-start gap-4 border-b border-[#f4e8e5] pb-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[10px] bg-[#ffe3df] text-[#A13D3F]">
          <Home size={19} aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <small className="text-[9px] text-[#887d7e]">SERVICES</small>
          {selectedServices.map((service) => (
            <div key={service.id} className="mt-1">
              <b className="text-[13px]">{service.name}</b>
              <p className="text-[10px] text-[#74696a]">
                {service.price ? currency(service.price) : "Unavailable"} / {service.unit} ·{" "}
                {service.basis === "pet" ? "per pet" : "per booking"}
              </p>
            </div>
          ))}
          {!selectedServices.length && (
            <p className="text-xs">Choose services</p>
          )}
        </div>
      </div>

      <div className="mb-4 flex min-h-[76px] items-start gap-4 border-b border-[#f4e8e5] pb-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[10px] bg-[#fce9e9] text-[#A13D3F]">
          <Heart size={19} aria-hidden="true" />
        </span>
        <div>
          <small className="text-[9px] text-[#887d7e]">PETS</small>
          {selectedPets.map((pet) => (
            <b key={pet.pet_id} className="block text-[13px]">
              {pet.pet_name}
            </b>
          ))}
          {!selectedPets.length && <p className="text-xs">Choose pets</p>}
        </div>
      </div>

      <div className="mb-5 flex min-h-[76px] items-start gap-4 border-b border-[#f4e8e5] pb-4">
        <span className="grid h-12 w-12 shrink-0 place-items-center rounded-[10px] bg-[#d9f5e8] text-[#168866]">
          <CalendarDays size={19} aria-hidden="true" />
        </span>
        <div>
          <small className="text-[9px] text-[#887d7e]">SCHEDULE</small>
          {selectedServices.map((service) => {
            const range = serviceDateMode(service.name, service.unit) === "range";
            const schedule = draft.schedules[service.id];
            const selectedDate = range
              ? draft.startDate && draft.endDate
                ? `${bookingDate(draft.startDate)} – ${bookingDate(draft.endDate)}`
                : "Select start and end dates"
              : schedule?.date
                ? bookingDate(schedule.date)
                : "Select one session date";
            return (
              <p key={service.id} className="mt-1 text-[11px]">
                <b>{service.name}:</b> {selectedDate}
              </p>
            );
          })}
          {!selectedServices.length && <p className="text-xs">Choose a service first</p>}
        </div>
      </div>

      <div
        className="pt-1 text-[11px] text-[#736767]"
        aria-live="polite"
      >
        {price?.lines.map((line) => (
          <div key={line.serviceId} className="mb-3">
            <p className="flex justify-between gap-2">
              <span>
                {line.name} · {line.unit === "day"
                  ? `${line.quantity} billable ${line.quantity === 1 ? "day" : "days"}`
                  : "one session"}
                {line.basis === "pet"
                  ? ` × ${line.petMultiplier} pets`
                  : ""}
              </span>
              <b className="shrink-0 whitespace-nowrap">
                {currency(line.total)}
              </b>
            </p>
            <p className="mt-1 text-[10px]">
              {line.unit === "day"
                ? `Daily rate: ${currency(line.price)} · ${bookingDate(line.startsAt)} – ${bookingDate(line.endsAt)}`
                : `Session rate: ${currency(line.price)} · ${bookingTime(line.startsAt)}`}
            </p>
          </div>
        ))}
        <p className="mt-4 flex flex-wrap justify-between gap-2 border-t border-[#f0e3e1] ps-display pt-4 text-[20px] font-bold text-[#A13D3F]">
          <span>Total</span>
          <b className="whitespace-nowrap">
            {quoting ? "Calculating…" : price ? currency(price.total) : "—"}
          </b>
        </p>
        {!price && (
          <p className="mt-2 text-xs">
            {quoting
              ? "Checking prices and availability…"
              : quoteError || "Complete selections to see your total."}
          </p>
        )}
      </div>

      {path.endsWith("/instructions") ? (
        <button
          type="button"
          onClick={() => void submit()}
          disabled={submitting || quoting || !price}
          className="mt-5 h-12 w-full rounded-lg bg-[#A13D3F] text-[13px] font-bold text-white transition hover:bg-[#8f3438] disabled:opacity-50"
        >
          {submitting ? "Requesting…" : "Confirm Booking →"}
        </button>
      ) : (
        <BookingStepLink
          step={
            path.endsWith("/pet")
              ? "dates"
              : path.endsWith("/dates")
                ? "instructions"
                : "pet"
          }
          disabled={
            !draft.serviceIds.length ||
            (path.endsWith("/pet") && !draft.petIds.length) ||
            (path.endsWith("/dates") && !price)
          }
          className="mt-5 h-12 w-full rounded-lg bg-[#A13D3F] text-[13px] font-bold text-white transition hover:bg-[#8f3438] disabled:opacity-50"
        >
          Continue →
        </BookingStepLink>
      )}
      </div>
    </aside>
  );
}
