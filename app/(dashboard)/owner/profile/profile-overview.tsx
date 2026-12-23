import Image from "next/image";
import Link from "next/link";
import {
  ArrowRight, Bell, CalendarDays, ChevronRight, FileCheck2,
  PawPrint, Pencil, Phone, Plus, ShieldCheck, UserRound,
} from "lucide-react";
import styles from "./profile.module.css";

type OwnerProfile = {
  address: string | null;
  city: string | null;
  emergency_contact: string | null;
  bio: string | null;
  booking_updates_enabled: boolean | null;
  caregiver_messages_enabled: boolean | null;
  identity_verification: {
    status: string;
    rejection_reason: string | null;
    documents: { document_type: string }[];
  } | null;
  users: {
    first_name: string | null;
    last_name: string | null;
    email: string | null;
    phone_number: string | null;
    created_at: Date | null;
    emailVerified: boolean;
  };
  pet: {
    pet_id: bigint;
    pet_name: string;
    species: string | null;
    breed: string | null;
    age: number | null;
    photo: string | null;
  }[];
};

const documents = [
  { type: "nic_front", label: "NIC front" },
  { type: "nic_back", label: "NIC back" },
  { type: "selfie_with_nic", label: "Selfie holding NIC" },
];

const verificationLabels: Record<string, string> = {
  not_submitted: "Not submitted", pending: "Pending", approved: "Approved", rejected: "Rejected",
};

function display(value: string | null | undefined) {
  return value?.trim() || "Not provided";
}

export function ProfileOverview({ owner }: { owner: OwnerProfile | null }) {
  const user = owner?.users;
  const fullName = `${user?.first_name ?? ""} ${user?.last_name ?? ""}`.trim() || "Pet Owner";
  const initials = fullName.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  const memberSince = user?.created_at && new Intl.DateTimeFormat("en-LK", {
    month: "long", year: "numeric", timeZone: "Asia/Colombo",
  }).format(user.created_at);
  const pets = owner?.pet ?? [];
  const verification = owner?.identity_verification;
  const status = verification?.status ?? "not_submitted";
  const submitted = new Set(verification?.documents.map(({ document_type }) => document_type));
  const preferences = [
    { title: "Booking updates & check-ins", enabled: owner?.booking_updates_enabled ?? true },
    { title: "Caregiver messages", enabled: owner?.caregiver_messages_enabled ?? true },
  ];
  const fields = [
    { label: "Email address", value: user?.email },
    { label: "Phone number", value: user?.phone_number },
    { label: "City / region", value: owner?.city },
    { label: "Residential address", value: owner?.address },
  ];

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <header className={styles.heading}>
          <h1>My profile</h1>
          <Link href="/owner/profile/edit" className={styles.primary}><Pencil size={17} /> Edit profile</Link>
        </header>

        <section className={styles.identity} aria-label="Profile overview">
          <div className={styles.person}>
            <span className={styles.avatar} aria-hidden="true">{initials}</span>
            <div>
              <h2>{fullName}</h2>
              <span className={styles.badge} data-tone={user?.emailVerified ? "success" : "warning"}>
                {user?.emailVerified ? "Email verified" : "Email not verified"}
              </span>
            </div>
          </div>
          {memberSince && <div className={styles.member}><CalendarDays size={17} /> Member since {memberSince}</div>}
        </section>

        <div className={styles.columns}>
          <div className={styles.stack}>
            <section className={styles.panel}>
              <h2><UserRound size={19} /> Personal information</h2>
              <dl className={styles.fields}>
                {fields.map(({ label, value }) => (
                  <div key={label}><dt>{label}</dt><dd>{display(value)}</dd></div>
                ))}
                <div className={styles.bio}><dt>About me</dt><dd>{display(owner?.bio)}</dd></div>
              </dl>
            </section>

            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <h2><ShieldCheck size={19} /> Identity verification</h2>
                <span className={styles.badge} data-tone={status}>{verificationLabels[status] ?? status}</span>
              </div>
              <ul className={styles.documents}>
                {documents.map(({ type, label }) => (
                  <li key={type}>
                    <FileCheck2 size={17} />
                    <div><strong>{label}</strong><span>{submitted.has(type) ? "Uploaded" : "Not submitted"}</span></div>
                  </li>
                ))}
              </ul>
              {status === "pending" && <p className={styles.note}>Your documents are awaiting administrator review.</p>}
              {status === "rejected" && verification?.rejection_reason && (
                <p className={styles.note}><strong>Rejection reason</strong><br />{verification.rejection_reason}</p>
              )}
              <Link className={styles.secondary} href="/owner/profile/edit#identity-verification">
                Manage documents <ArrowRight size={16} />
              </Link>
            </section>
          </div>

          <div className={styles.stack}>
            <section className={styles.panel}>
              <div className={styles.panelHead}>
                <h2><PawPrint size={19} /> My pets <span className={styles.count}>{pets.length}</span></h2>
                <Link className={styles.textLink} href="/owner/pets">View all <ArrowRight size={15} /></Link>
              </div>
              {pets.length ? (
                <ul className={styles.pets}>
                  {pets.slice(0, 4).map((pet) => (
                    <li key={pet.pet_id.toString()}>
                      <Link href={`/owner/pets/${pet.pet_id}`}>
                        <span className={styles.petPhoto}>
                          {pet.photo ? <Image src={pet.photo} alt="" fill unoptimized /> : <PawPrint size={19} />}
                        </span>
                        <span>
                          <strong>{pet.pet_name}</strong>
                          <small>{[pet.species || "Pet", pet.breed, pet.age == null ? null : `${pet.age} ${pet.age === 1 ? "year" : "years"} old`].filter(Boolean).join(" · ")}</small>
                        </span>
                        <ChevronRight size={16} />
                      </Link>
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.note}>No pets registered yet.</p>}
              <Link className={styles.add} href="/owner/pets/add"><Plus size={17} /> Add a pet</Link>
            </section>

            <section className={styles.panel}>
              <h2><Phone size={19} /> Emergency contact</h2>
              <p className={styles.contact}>{display(owner?.emergency_contact)}</p>
            </section>

            <section className={styles.panel}>
              <h2><Bell size={19} /> Notification preferences</h2>
              <p className={styles.note}>In-app notifications</p>
              <dl className={styles.preferences}>
                {preferences.map(({ title, enabled }) => (
                  <div key={title}><dt>{title}</dt><dd className={styles.badge} data-tone={enabled ? "success" : undefined}>{enabled ? "On" : "Off"}</dd></div>
                ))}
              </dl>
            </section>
          </div>
        </div>
      </div>
    </main>
  );
}
