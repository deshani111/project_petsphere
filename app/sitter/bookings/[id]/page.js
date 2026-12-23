"use client";

import Image from "next/image";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft, CalendarDays, ClipboardList, MessageSquare, PawPrint,
  Phone, Star, UserRound,
} from "lucide-react";
import { BookingActivity } from "../../../../components/bookings/booking-activity";
import { BookingDecision } from "../../../../components/bookings/booking-decision";
import { BookingPayments } from "../../../../components/bookings/booking-payments";
import { BookingStatusBadge } from "../../../../components/bookings/booking-status-badge";
import { useBookingDetails } from "../../../../components/bookings/use-booking-details";
import { bookingDate, bookingMoney, bookingNotes, bookingTime } from "../../../../lib/booking-display";
import styles from "./details.module.css";

function dateRange(start, end) {
  const first = bookingDate(start);
  const last = bookingDate(end);
  return end && first !== last ? `${first} – ${last}` : first;
}

function Notes({ notes }) {
  return <dl className={styles.notes}>
    {notes.map(({ label, text }, index) => (
      <div key={index}>
        <dt>{label}</dt>
        <dd>{text}</dd>
      </div>
    ))}
  </dl>;
}

function PetCare({ booking }) {
  const shared = bookingNotes(booking.notes);
  return <section className={styles.card}>
    <h2><PawPrint size={19} />Pet details</h2>
    {booking.pets.map(pet => {
      const notes = bookingNotes(pet.instructions);
      const facts = [
        pet.species, pet.breed,
        pet.age != null && `${pet.age} ${Number(pet.age) === 1 ? "year" : "years"}`,
        pet.weight && `${pet.weight} kg`,
      ].filter(Boolean);
      return <article className={styles.pet} key={pet.id}>
        <div className={styles.identity}>
          {pet.photo
            ? <Image src={pet.photo} alt="" width={76} height={76} unoptimized />
            : <span><PawPrint size={28} /></span>}
          <div>
            <h3>{pet.name}</h3>
            <p>{facts.join(" · ")}</p>
          </div>
        </div>
        {notes.length > 0 && <Notes notes={notes} />}
      </article>;
    })}
    <div className={styles.instructions}>
      <h3><ClipboardList size={17} />Care instructions</h3>
      {shared.length ? <Notes notes={shared} /> : <p>No shared care instructions provided.</p>}
    </div>
  </section>;
}

function RequestedCare({ booking }) {
  return <section className={styles.card}>
    <h2><CalendarDays size={19} />Requested care</h2>
    {booking.services.length ? booking.services.map(line => {
      const range = ["day", "night"].includes(line.unit);
      const schedule = range ? dateRange(line.startsAt, line.endsAt) : bookingTime(line.startsAt);
      return <article key={line.id} className={styles.service}>
        <div>
          <h3>{line.name}</h3>
          <p>{schedule}{!range && line.startsAt && " · Sri Lanka time"}</p>
          <p>{bookingMoney(line.price)} × {line.quantity} {line.unit}{line.quantity !== 1 && "s"}
            {line.basis === "pet" ? ` × ${line.petMultiplier} pet${line.petMultiplier === 1 ? "" : "s"}` : " · Per booking"}
          </p>
        </div>
        <strong>{bookingMoney(line.total)}</strong>
      </article>;
    }) : <div className={styles.service}>
      <div><h3>{booking.service}</h3><p>Service pricing and schedule unavailable.</p></div>
    </div>}
    <div className={styles.total}>
      Booking total
      <strong>{booking.pricing?.totalKnown === false ? "Not available" : bookingMoney(booking.total)}</strong>
    </div>
  </section>;
}

function Owner({ booking, reviews }) {
  return <section className={styles.card}>
    <h2><UserRound size={19} />Pet owner</h2>
    <h3>{booking.owner.name}</h3>
    {booking.owner.phone && <a className={styles.phone} href={`tel:${booking.owner.phone}`}>
      <Phone size={15} />{booking.owner.phone}
    </a>}
    <Link className={styles.message} href={`/sitter/messages?bookingId=${encodeURIComponent(booking.id)}`}>
      <MessageSquare size={17} />Message owner
    </Link>
    {booking.status === "pending" && reviews.length > 0 && <div className={styles.history}>
      <h3>Your history with this owner</h3>
      {reviews.map(review => <article key={review.id}>
        <strong>{review.ownerName} <Star size={14} /> {review.rating}/5</strong>
        {review.comment && <p>{review.comment}</p>}
      </article>)}
    </div>}
  </section>;
}

export default function BookingDetails() {
  const { id } = useParams();
  const { booking, previousOwnerReviews, error, retry } = useBookingDetails(
    typeof id === "string" ? id : "", "sitter"
  );

  return <div className={styles.page}>
    <div className={styles.content}>
      <Link href="/sitter/bookings" className={styles.back}>
        <ArrowLeft size={16} />My bookings
      </Link>
      {error && <div role="alert" className={styles.alert}>
        {error} <button onClick={retry}>Try again</button>
      </div>}
      {!booking && !error && <p className={styles.card} role="status">Loading booking…</p>}
      {booking && <>
        <header className={styles.heading}>
          <div>
            <div className={styles.title}>
              <h1>Booking #{booking.id}</h1>
              <BookingStatusBadge status={booking.status} />
            </div>
            <p><CalendarDays size={16} />{dateRange(booking.startDate, booking.endDate)}</p>
          </div>
          {["pending", "confirmed", "in_progress"].includes(booking.status) &&
            <div className={styles.actions}>
              <BookingDecision key={booking.id} id={booking.id} status={booking.status} onChanged={retry} />
            </div>}
        </header>
        {booking.rejectionReason && <p className={styles.alert}>Rejection reason: {booking.rejectionReason}</p>}
        {booking.cancellationReason && <p className={styles.alert}>Cancellation reason: {booking.cancellationReason}</p>}
        <div className={styles.grid}>
          <div className={styles.column}>
            <PetCare booking={booking} />
            <RequestedCare booking={booking} />
            <div className={styles.activity}>
              <BookingActivity booking={booking} />
              {booking.decidedAt && <p>Decision recorded {bookingTime(booking.decidedAt)} · Sri Lanka time</p>}
            </div>
          </div>
          <div className={styles.column}>
            <Owner booking={booking} reviews={previousOwnerReviews} />
            <div className={styles.payment}>
              <BookingPayments booking={booking} />
            </div>
          </div>
        </div>
      </>}
    </div>
  </div>;
}
