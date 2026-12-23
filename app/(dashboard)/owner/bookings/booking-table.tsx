"use client";

import Image from "next/image";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowUpRight, CalendarCheck, CalendarDays, ChevronLeft, ChevronRight,
  Clock3, PawPrint, Plus, ReceiptText, Search, X,
} from "lucide-react";
import { BookingStatusBadge } from "../../../../components/bookings/booking-status-badge";
import styles from "./bookings-list.module.css";

export type BookingRow = {
  id: string;
  sitter: string;
  sitterPhoto?: string | null;
  pet: string;
  service: string;
  dates: string;
  status: string;
  amount: string;
};

const statuses = [
  ["all", "All"], ["pending", "Pending"], ["confirmed", "Confirmed"],
  ["upcoming", "Upcoming"], ["in_progress", "In progress"], ["completed", "Completed"],
  ["rejected", "Rejected"], ["cancelled", "Cancelled"],
] as const;

type StatusFilter = (typeof statuses)[number][0];
const pageSize = 6;

function statusKey(status: string) {
  const value = status.trim().toLowerCase();
  if (value === "canceled") return "cancelled";
  if (value === "declined") return "rejected";
  return value;
}

function BookingAvatar({ photo, sitter }: { photo?: string | null; sitter: string }) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const initials = sitter.trim().split(/\s+/).slice(0, 2).map((name) => name[0]).join("").toUpperCase();
  return (
    <span className={styles.avatar} aria-hidden="true">
      {photo && photo !== failedPhoto ? (
        <Image src={photo} alt="" fill unoptimized onError={() => setFailedPhoto(photo)} />
      ) : initials || <PawPrint size={19} />}
    </span>
  );
}

export function BookingTable({ bookings }: { bookings: BookingRow[] }) {
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const { counts, matching, upcoming, pendingCount, hasUpcoming } = useMemo(() => {
    const query = search.trim().toLowerCase();
    const counts = new Map<string, number>();
    const matching: BookingRow[] = [];
    let upcoming = 0;
    let pendingCount = 0;
    let hasUpcoming = false;

    for (const booking of bookings) {
      const status = statusKey(booking.status);
      if (["confirmed", "upcoming", "in_progress"].includes(status)) upcoming++;
      if (status === "pending") pendingCount++;
      if (status === "upcoming") hasUpcoming = true;
      if (![booking.id, booking.sitter, booking.pet, booking.service].join(" ").toLowerCase().includes(query)) continue;
      counts.set("all", (counts.get("all") ?? 0) + 1);
      counts.set(status, (counts.get(status) ?? 0) + 1);
      if (filter === "all" || status === filter) matching.push(booking);
    }
    return { counts, matching, upcoming, pendingCount, hasUpcoming };
  }, [bookings, filter, search]);

  const pageCount = Math.max(1, Math.ceil(matching.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const first = (currentPage - 1) * pageSize;
  const rows = matching.slice(first, first + pageSize);
  const pageNumbers = [...new Set([1, currentPage - 1, currentPage, currentPage + 1, pageCount])]
    .filter((number) => number >= 1 && number <= pageCount);

  function clearFilters() {
    setSearch("");
    setFilter("all");
    setPage(1);
  }

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <header className={styles.heading}>
          <h1>My bookings</h1>
          <div className={styles.actions}>
            <Link href="/owner/payments" className={styles.secondary}><ReceiptText size={17} /> Payment history</Link>
            <Link href="/owner/bookings/new" className={styles.primary}><Plus size={18} /> New booking</Link>
          </div>
        </header>

        <section className={styles.summary} aria-label="Booking summary">
          {[
            { label: "Total bookings", value: bookings.length, icon: CalendarDays, tone: styles.rose },
            { label: "Confirmed & ongoing", value: upcoming, icon: CalendarCheck, tone: styles.mint },
            { label: "Awaiting response", value: pendingCount, icon: Clock3, tone: styles.gold },
          ].map(({ label, value, icon: Icon, tone }) => (
            <div key={label}>
              <span className={tone}><Icon size={22} /></span>
              <div>{label}<strong>{value}</strong></div>
            </div>
          ))}
        </section>

        {bookings.length > 0 && (
          <div className={styles.toolbar}>
            <div className={styles.filters} role="group" aria-label="Filter bookings by status">
              {statuses.filter(([value]) => value !== "upcoming" || filter === value || hasUpcoming).map(([value, label]) => (
                <button key={value} type="button" aria-pressed={filter === value} onClick={() => {
                  setFilter(value);
                  setPage(1);
                }}>{label}<span>{counts.get(value) ?? 0}</span></button>
              ))}
            </div>
            <div className={styles.search}>
              <Search size={17} aria-hidden="true" />
              <input type="search" aria-label="Search bookings" placeholder="Search bookings" value={search}
                onChange={(event) => { setSearch(event.target.value); setPage(1); }} />
              {search && <button type="button" aria-label="Clear search" onClick={() => {
                setSearch("");
                setPage(1);
              }}><X size={16} /></button>}
            </div>
          </div>
        )}

        <section className={styles.panel} aria-label="Your bookings">
          {rows.length > 0 ? (
            <ul className={styles.list}>
              {rows.map((booking) => (
                <li key={booking.id}>
                  <Link href={`/owner/bookings/${booking.id}`} className={styles.row}
                    aria-label={`View booking ${booking.id}: ${booking.service} for ${booking.pet}`}>
                    <BookingAvatar photo={booking.sitterPhoto} sitter={booking.sitter} />
                    <div className={styles.identity}>
                      <h2>{booking.service}</h2>
                      <p>{booking.pet} <span aria-hidden="true">·</span> {booking.sitter}</p>
                    </div>
                    <span className={styles.dates}><CalendarDays size={16} />{booking.dates}</span>
                    <div className={styles.total}>
                      <BookingStatusBadge status={statusKey(booking.status)} label={statusKey(booking.status) === "upcoming" ? "Upcoming" : undefined} />
                      <strong>{booking.amount}</strong>
                    </div>
                    <ArrowUpRight size={18} className={styles.arrow} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <div className={styles.empty}>
              <span className={styles.rose}>{bookings.length ? <Search size={24} /> : <PawPrint size={24} />}</span>
              <h2>{bookings.length ? "No matching bookings" : "No bookings yet"}</h2>
              <p>{bookings.length ? "Try a different search or status." : "Find care for your pet and track it here."}</p>
              {bookings.length ? (
                <button type="button" className={styles.secondary} onClick={clearFilters}>Clear filters</button>
              ) : (
                <Link className={styles.primary} href="/owner/bookings/new"><Plus size={18} /> New booking</Link>
              )}
            </div>
          )}

          {bookings.length > 0 && (
            <footer className={styles.footer}>
              <p role="status">{rows.length > 0 ? `Showing ${first + 1}–${first + rows.length} of ${matching.length} bookings` : "0 bookings found"}</p>
              {pageCount > 1 && (
                <nav aria-label="Booking pagination" className={styles.pagination}>
                  <button type="button" aria-label="Previous page" disabled={currentPage === 1}
                    onClick={() => setPage(currentPage - 1)}><ChevronLeft size={17} /></button>
                  {pageNumbers.map((number, index) => (
                    <span key={number}>
                      {index > 0 && number - pageNumbers[index - 1] > 1 && <span aria-hidden="true">…</span>}
                      <button type="button" aria-label={`Page ${number}`} aria-current={number === currentPage ? "page" : undefined}
                        onClick={() => setPage(number)}>{number}</button>
                    </span>
                  ))}
                  <button type="button" aria-label="Next page" disabled={currentPage === pageCount}
                    onClick={() => setPage(currentPage + 1)}><ChevronRight size={17} /></button>
                </nav>
              )}
            </footer>
          )}
        </section>
      </div>
    </main>
  );
}
