"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Image from "next/image";
import {
  ArrowRight, ArrowUpRight, CalendarCheck, CalendarDays, ChevronRight,
  MessageCircle, PawPrint, Pencil, Plus, Search, Trash2,
} from "lucide-react";
import { type ApiPet, getApiMessage } from "../../lib/pet-api";
import { BookingStatusBadge } from "../bookings/booking-status-badge";
import styles from "./dashboard-overview.module.css";

export type DashboardBooking = {
  id: string;
  sitter: string;
  pet: string;
  service: string;
  date: string | null;
  endDate: string | null;
  status: string;
  amount: string;
  sitterImage?: string | null;
};

type DashboardOverviewProps = {
  userName: string;
  activeBookings: number;
  totalBookings: number;
  unreadMessages: number;
  bookings: DashboardBooking[];
  bookingPreviews?: Partial<Record<"All" | "Upcoming" | "Completed", DashboardBooking[]>>;
};

function formatDate(value: string | null) {
  if (!value) return "Date to be confirmed";

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "Asia/Colombo",
  }).format(new Date(value));
}

export function DashboardOverview({
  userName,
  activeBookings,
  totalBookings,
  unreadMessages,
  bookings,
  bookingPreviews,
}: DashboardOverviewProps) {
  const router = useRouter();

  const [pets, setPets] = useState<ApiPet[]>([]);
  const [petsLoading, setPetsLoading] = useState(true);
  const [petsError, setPetsError] = useState("");

  const [deleteTarget, setDeleteTarget] = useState<ApiPet | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const deleteReturnFocus = useRef<HTMLElement | null>(null);

  const [bookingTab, setBookingTab] = useState<
    "All" | "Upcoming" | "Completed"
  >("All");

  const dialog = useRef<HTMLDialogElement>(null);

  // Load the owner's pets using the existing API.
  useEffect(() => {
    let active = true;

    (async () => {
      try {
        const response = await fetch("/api/pets", {
          cache: "no-store",
        });

        if (!response.ok) {
          throw new Error(await getApiMessage(response));
        }

        const data: ApiPet[] = await response.json();

        if (active) {
          setPets(data);
          setPetsError("");
        }
      } catch (error) {
        if (active) {
          setPetsError(
            error instanceof Error
              ? error.message
              : "Could not load your pets."
          );
        }
      } finally {
        if (active) {
          setPetsLoading(false);
        }
      }
    })();

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (deleteTarget) dialog.current?.showModal();
  }, [deleteTarget]);

  const filteredBookings = (bookingPreviews?.[bookingTab] ??
    (bookingTab === "All" ? bookings : [])).slice(0, 3);

  // Delete a pet using the existing backend endpoint.
  async function confirmDeletePet() {
    if (!deleteTarget || isDeleting) return;

    setIsDeleting(true);
    setDeleteError("");

    try {
      const response = await fetch(
        `/api/pets/${encodeURIComponent(deleteTarget.pet_id)}`,
        { method: "DELETE" }
      );

      if (!response.ok) {
        throw new Error(await getApiMessage(response));
      }

      setPets((current) =>
        current.filter(
          (pet) => pet.pet_id !== deleteTarget.pet_id
        )
      );

      dialog.current?.close();
      router.refresh();
    } catch (error) {
      setDeleteError(
        error instanceof Error
          ? error.message
          : "Could not delete this pet."
      );
    } finally {
      setIsDeleting(false);
    }
  }

  const displayedPets = pets.slice(0, 4);
  const tabs = ["All", "Upcoming", "Completed"] as const;

  const stats = [
    { label: "My pets", value: petsLoading || petsError ? "—" : pets.length, icon: PawPrint, tone: styles.rose, href: "/owner/pets" },
    { label: "Active bookings", value: activeBookings, icon: CalendarCheck, tone: styles.mint, href: "/owner/bookings" },
    { label: "Total bookings", value: totalBookings, icon: CalendarDays, tone: styles.gold, href: "/owner/bookings" },
    { label: "Unread messages", value: unreadMessages, icon: MessageCircle, tone: styles.lilac, href: "/owner/messages" },
  ];

  return (
    <main className={`ps-owner-dashboard ${styles.page}`}>
      <div className={styles.content}>
        <section className={styles.hero}>
          <Image src="/sitter-welcome.svg" width={440} height={240} alt="" loading="eager" fetchPriority="high" />
          <div>
            <h1>Welcome back, {userName.split(/\s+/)[0]}!</h1>
            <p>Here’s what’s happening with your pets today.</p>
            <div className={styles.actions}>
              <Link href="/owner/sitters"><Search size={17} />Find a sitter</Link>
              <Link href="/owner/pets/add"><Plus size={18} />Add pet</Link>
            </div>
          </div>
        </section>

        <section aria-label="Overview" className={styles.stats}>
          {stats.map(({ label, value, icon: Icon, tone, href }) => (
            <Link key={label} href={href} className={styles.stat}>
              <span className={tone}><Icon size={22} /></span>
              <div>{label}<strong>{value}</strong></div>
              <ArrowUpRight size={16} />
            </Link>
          ))}
        </section>

        <div className={styles.columns}>
          <section id="bookings" className={styles.panel}>
            <div className={styles.heading}>
              <h2>My bookings</h2>
              <Link href="/owner/bookings">View all <ArrowRight size={15} /></Link>
            </div>
            <div className={styles.filters} role="group" aria-label="Filter bookings">
              {tabs.map((tab) => (
                <button key={tab} type="button" aria-pressed={bookingTab === tab}
                  onClick={() => setBookingTab(tab)}>{tab}</button>
              ))}
            </div>
            <div aria-live="polite">
              {filteredBookings.map((booking) => (
                <Link key={booking.id} href={`/owner/bookings/${booking.id}`} className={styles.booking}>
                  <div className={styles.info}>
                    <strong>{booking.service} · {booking.pet}</strong>
                    <p>{booking.sitter}</p>
                    <p><CalendarDays size={14} />{formatDate(booking.date)}</p>
                  </div>
                  <div className={styles.price}>
                    <BookingStatusBadge status={booking.status} />
                    <strong>{booking.amount}</strong>
                  </div>
                  <ChevronRight size={17} />
                </Link>
              ))}
              {!filteredBookings.length && (
                <div className={styles.empty}>
                  <CalendarDays />
                  <strong>{bookingTab === "All" ? "No bookings yet" : `No ${bookingTab.toLowerCase()} bookings`}</strong>
                  <Link href="/owner/bookings/new">Book pet care <ArrowRight size={15} /></Link>
                </div>
              )}
            </div>
          </section>

          <section className={styles.panel}>
            <div className={styles.heading}>
              <h2>My pets</h2>
              <Link href="/owner/pets">View all <ArrowRight size={15} /></Link>
            </div>
            {petsLoading ? <p role="status" className={styles.empty}>Loading pets…</p> :
              petsError ? <p role="alert" className={styles.empty}>{petsError}</p> :
              displayedPets.length ? displayedPets.map((pet) => (
                <div key={pet.pet_id} className={styles.pet}>
                  <Link href={`/owner/pets/${pet.pet_id}`}>
                    <span className={styles.avatar}>
                      {pet.photo ? <Image src={pet.photo} fill sizes="52px" alt="" /> : <PawPrint size={22} />}
                    </span>
                    <div className={styles.info}>
                      <strong>{pet.pet_name}</strong>
                      <p>{[pet.species, pet.breed].filter(Boolean).join(" · ") || "Pet"}</p>
                    </div>
                  </Link>
                  <Link aria-label={`Edit ${pet.pet_name}`} href={`/owner/pets/${pet.pet_id}/edit`}><Pencil size={16} /></Link>
                  <button type="button" aria-label={`Delete ${pet.pet_name}`} onClick={(event) => {
                    deleteReturnFocus.current = event.currentTarget;
                    setDeleteError("");
                    setDeleteTarget(pet);
                  }}><Trash2 size={16} /></button>
                </div>
              )) : (
                <div className={styles.empty}>
                  <PawPrint />
                  <strong>No pets yet</strong>
                  <p>Add a pet to start booking care.</p>
                </div>
              )}
            <Link className={styles.add} href="/owner/pets/add"><Plus size={17} />Add {pets.length ? "another" : "a"} pet</Link>
          </section>
        </div>
      </div>

      <dialog ref={dialog} aria-labelledby="delete-pet-title" className={styles.dialog}
        onCancel={(event) => { if (isDeleting) event.preventDefault(); }}
        onClose={() => {
          setDeleteTarget(null);
          deleteReturnFocus.current?.focus();
        }}>
        <h2 id="delete-pet-title">Delete pet?</h2>
        <p>Are you sure you want to delete {deleteTarget?.pet_name}?</p>
        {deleteError && <p role="alert">{deleteError}</p>}
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" disabled={isDeleting} onClick={() => dialog.current?.close()}
            className="ps-btn ps-btn--outline">Cancel</button>
          <button type="button" disabled={isDeleting} onClick={() => void confirmDeletePet()}
            className="ps-btn ps-btn--danger">{isDeleting ? "Deleting…" : "Delete"}</button>
        </div>
      </dialog>
    </main>
  );
}
