"use client";

import Link from "next/link";
import Image from "next/image";
import { useEffect, useState } from "react";
import { CalendarDays, Check, CheckCircle2, ChevronRight, ArrowRight, MessageSquare, PawPrint, Star, UserRound, WalletCards, X } from "lucide-react";
import { ModalDialog } from "../../components/shared/modal-dialog";
import { Skeleton, SkeletonCard, SkeletonTable } from "../../components/shared/skeleton";
import shared from "./page.module.css";
import styles from "./dashboard.module.css";

const money = (value) => `Rs. ${Number(value || 0).toLocaleString("en-LK", { minimumFractionDigits: 2 })}`;
const formatDate = (value) => value ? new Intl.DateTimeFormat("en-LK", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(new Date(value)) : "Date to be confirmed";
const dateRange = (booking) => booking.startDate ? `${formatDate(booking.startDate)}${booking.endDate && booking.endDate !== booking.startDate ? ` – ${formatDate(booking.endDate)}` : ""}` : "Date to be confirmed";
const statusLabel = (status) => String(status || "").replaceAll("_", " ");

function PetAvatar({ pet }) {
  return pet?.photo ? <Image className={styles.petPhoto} src={pet.photo} alt={`${pet.name} profile`} width={42} height={42} unoptimized /> : <span className={styles.petFallback} aria-label={`${pet?.name || "Pet"} has no profile photo`} role="img"><PawPrint size={16} /></span>;
}

function DashboardSkeleton() {
  return <div className={styles.page} aria-busy="true" aria-label="Loading dashboard"><div className={styles.content}><div className={styles.dashboardLoading}><Skeleton width="min(20rem, 72%)" height="2.2rem" /><Skeleton width="8rem" /><div className={styles.stats}>{Array.from({ length: 4 }, (_, index) => <SkeletonCard image={false} key={index} />)}</div><div className={styles.middle}><SkeletonCard image={false} /><SkeletonCard image={false} /></div><SkeletonTable rows={4} columns={6} /></div></div></div>;
}

export default function SitterDashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [processingId, setProcessingId] = useState("");
  const [declining, setDeclining] = useState(null);
  const [feedback, setFeedback] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetch("/api/sitter/dashboard", { cache: "no-store", signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.message || "Unable to load your dashboard.");
        return body;
      })
      .then((body) => {
        setData(body);
        setError("");
      })
      .catch((cause) => {
        if (cause.name !== "AbortError") setError(cause.message || "Unable to load your dashboard.");
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [reloadKey]);

  function retryDashboard() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  async function decideRequest(booking, status) {
    if (!booking || processingId) return;
    setProcessingId(booking.id);
    setFeedback("");
    setError("");
    try {
      const response = await fetch(`/api/sitter/bookings/${booking.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || "This request could not be updated.");
      setFeedback(status === "confirmed" ? "Booking request accepted." : "Booking request declined.");
      setDeclining(null);
      setLoading(true);
      setReloadKey((key) => key + 1);
    } catch (actionError) {
      setError(actionError.message || "This request could not be updated. Please try again.");
    } finally {
      setProcessingId("");
    }
  }

  if (loading && !data) return <DashboardSkeleton />;
  if (!data) return <div className={styles.page}><div className={styles.content}><section className={shared.errorState} role="alert"><h1>Dashboard unavailable</h1><p>{error || "We could not load your dashboard."}</p><button type="button" onClick={retryDashboard} disabled={loading}>{loading ? "Retrying…" : "Retry"}</button></section></div></div>;

  const stats = data.stats;
  const pendingRequest = data.pending?.find((booking) => booking.id === declining) || null;

  const firstName = data.sitter?.name?.trim().split(/\s+/)[0];
  const today = new Intl.DateTimeFormat("en-GB", {
    weekday: "long", day: "numeric", month: "long", timeZone: "Asia/Colombo",
  }).format(new Date());

  return <div className={styles.page}>
    <div className={styles.content} aria-busy={loading}>
      <header className={styles.hero}>
        <div className={styles.date}><CalendarDays size={16} />{today}</div>
        <h1>Welcome back{firstName && `, ${firstName}`}!</h1>
        <p>{stats.pending ? `You have ${stats.pending} booking request${stats.pending === 1 ? "" : "s"} to review.` : "You're all caught up on booking requests."}</p>
        <div className={styles.actions}>
          <Link className={styles.primary} href="/sitter/bookings">My bookings <ArrowRight size={16} /></Link>
          <Link className={styles.secondary} href="/sitter/services">Manage services</Link>
        </div>
      </header>

      {feedback && <p className={shared.feedback} role="status">{feedback}</p>}
      {error && <div className={shared.inlineError} role="alert"><span>{error}</span><button type="button" onClick={retryDashboard} disabled={loading}>Retry</button></div>}

      <section className={styles.stats} aria-label="Dashboard statistics">
        <Stat icon={WalletCards} label="Monthly earnings" value={money(stats.monthEarnings)} href="/sitter/earnings">
          {money(stats.totalEarnings)} all time
        </Stat>
        <Stat icon={CalendarDays} label="Upcoming bookings" value={stats.upcoming} href="/sitter/bookings">
          {stats.totalBookings} total bookings
        </Stat>
        <Stat icon={Star} label="Average rating" value={stats.averageRating == null ? "New sitter" : stats.averageRating.toFixed(1) + " / 5"}
          href={process.env.NEXT_PUBLIC_REVIEW_SYSTEM_ENABLED !== "false" ? "/sitter/reviews" : null}>
          {stats.reviewCount ? `${stats.reviewCount} verified review${stats.reviewCount === 1 ? "" : "s"}` : "No reviews yet"}
        </Stat>
        <Stat icon={PawPrint} label="Active services" value={stats.activeServices} href="/sitter/services">
          {stats.completed} completed · {stats.cancelled} cancelled
        </Stat>
      </section>

      <div className={styles.middle}>
        <section className={styles.panel}>
          <PanelTitle title="Pending requests" count={stats.pending} />
          {data.pending?.length ? data.pending.map(booking =>
            <article key={booking.id} className={styles.request}>
              <div className={styles.pet}>
                <PetAvatar pet={booking.pet} />
                <div><strong>{booking.pet.name}</strong> <span>{booking.pet.breed || booking.pet.species}</span>
                  <small>Owner · {booking.owner.name}</small>
                </div>
              </div>
              <p><PawPrint size={15} />{booking.service}</p>
              <p><CalendarDays size={15} />{dateRange(booking)}</p>
              <div className={styles.actions}>
                <button className={styles.primary} onClick={() => decideRequest(booking, "confirmed")} disabled={Boolean(processingId) || loading}>
                  <Check size={16} />{processingId === booking.id ? "Updating…" : "Accept"}
                </button>
                <button className={styles.secondary} onClick={() => setDeclining(booking.id)} disabled={Boolean(processingId) || loading}>
                  <X size={16} />Decline
                </button>
              </div>
            </article>
          ) : <Empty icon={CheckCircle2} text="No pending requests" detail="New requests will appear here." />}
        </section>

        <section className={styles.panel}>
          <PanelTitle title="Upcoming bookings" />
          {data.upcomingBookings.length ? data.upcomingBookings.map(booking =>
            <Link key={booking.id} href={`/sitter/bookings/${booking.id}`} className={styles.visit}>
              <PetAvatar pet={booking.pet} />
              <div>
                <strong>{booking.pet.name}</strong> <span>· {booking.service}</span>
                <small>Owner · {booking.owner.name}</small>
                <small>{dateRange(booking)} · {booking.startTime || "Time to be confirmed"}</small>
              </div>
              <span className={styles.status}>{statusLabel(booking.status)}</span>
              <ChevronRight size={17} />
            </Link>
          ) : <Empty icon={CalendarDays} text="No upcoming bookings" detail="Your next confirmed visits will appear here." />}
        </section>
      </div>

      <nav className={styles.shortcuts} aria-label="Quick actions">
        <Link href="/sitter/messages"><MessageSquare size={19} />Messages {stats.unreadMessages > 0 && <b>{stats.unreadMessages} unread</b>}<ChevronRight size={16} /></Link>
        <Link href="/sitter/services"><PawPrint size={19} />My services<ChevronRight size={16} /></Link>
        <Link href="/sitter/Profile"><UserRound size={19} />My profile{data.sitter?.verified && <CheckCircle2 size={16} aria-label="Verified" />}<ChevronRight size={16} /></Link>
      </nav>
    </div>
  <ModalDialog open={Boolean(pendingRequest)} title="Decline booking request" onClose={() => !processingId && setDeclining(null)}><p className={shared.dialogText}>Decline the request for {pendingRequest?.pet.name}? The pet owner will be notified and this cannot be undone.</p><div className={shared.dialogActions}><button type="button" className={shared.declineButton} onClick={() => decideRequest(pendingRequest, "rejected")} disabled={Boolean(processingId)}>{processingId ? "Declining…" : "Decline request"}</button><button type="button" className={shared.dialogCancel} onClick={() => setDeclining(null)} disabled={Boolean(processingId)}>Keep request</button></div></ModalDialog>
  </div>;
}

function Stat({ icon: Icon, label, value, href, children }) {
  const Element = href ? Link : "article";
  return <Element href={href || undefined} className={styles.stat}>
    <div><i><Icon size={18} /></i>{label}</div>
    <strong>{value}</strong>
    <small>{children}</small>
  </Element>;
}

function PanelTitle({ title, count }) {
  return <div className={styles.title}>
    <h2>{title} {count != null && <b>{count}</b>}</h2>
    <Link href="/sitter/bookings" aria-label={`View all bookings from ${title}`}>View all <ChevronRight size={15} /></Link>
  </div>;
}

function Empty({ icon: Icon, text, detail }) {
  return <div className={styles.empty}>
    <Icon size={26} /><strong>{text}</strong><small>{detail}</small>
  </div>;
}
