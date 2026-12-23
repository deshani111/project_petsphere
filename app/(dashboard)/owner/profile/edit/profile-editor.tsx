"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import {
  ArrowLeft, ArrowRight, Bell, CalendarDays, ChevronRight, FileCheck2,
  PawPrint, Phone, Plus, Save, ShieldCheck, Trash2, Upload, UserRound,
} from "lucide-react";
import profile from "../profile.module.css";
import styles from "./profile-editor.module.css";

type EditableProfile = {
  fullName: string;
  phone: string;
  city: string;
  address: string;
  emergencyContact: string;
  bio: string;
  bookingUpdatesEnabled: boolean;
  caregiverMessagesEnabled: boolean;
  newsletterEnabled: boolean;
};

type VerificationDocumentType = "nic_front" | "nic_back" | "selfie_with_nic";
type VerificationStatus = "not_submitted" | "pending" | "approved" | "rejected";

type VerificationDocument = { type: VerificationDocumentType; previewUrl: string };

type OwnerProfileEditorProps = {
  initialProfile: EditableProfile & {
    email: string;
    memberSince: string;
    emailVerified: boolean;
    identityVerification: {
      status: VerificationStatus;
      rejectionReason: string | null;
      submittedAt: string | null;
      documents: VerificationDocument[];
    };
    pets: Array<{
      id: string;
      name: string;
      species: string | null;
      breed: string | null;
      age: number | null;
      photo: string | null;
    }>;
  };
};

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "PO";
}

function Field({ label, name, value, onChange, type = "text", maxLength, required = false, autoComplete, className = "" }: {
  label: string;
  name: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  maxLength: number;
  required?: boolean;
  autoComplete?: string;
  className?: string;
}) {
  return (
    <label className={className}>
      <span>{label}</span>
      <input
        id={name}
        className={styles.input}
        type={type}
        name={name}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={maxLength}
        required={required}
        autoComplete={autoComplete ?? "off"}
      />
    </label>
  );
}

function PreferenceSwitch({ label, checked, onChange }: { label: string; checked: boolean; onChange: (checked: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className={styles.toggle}>
      <span />
    </button>
  );
}

function verificationLabel(status: VerificationStatus) {
  return {
    not_submitted: "Not submitted",
    pending: "Pending",
    approved: "Approved",
    rejected: "Rejected",
  }[status];
}

const verificationDocuments: Array<{ type: VerificationDocumentType; label: string }> = [
  { type: "nic_front", label: "NIC front" },
  { type: "nic_back", label: "NIC back" },
  { type: "selfie_with_nic", label: "Selfie holding NIC" },
];

export default function OwnerProfileEditor({ initialProfile }: OwnerProfileEditorProps) {
  const router = useRouter();
  const [values, setValues] = useState<EditableProfile>(() => ({
    fullName: initialProfile.fullName,
    phone: initialProfile.phone,
    city: initialProfile.city,
    address: initialProfile.address,
    emergencyContact: initialProfile.emergencyContact,
    bio: initialProfile.bio,
    bookingUpdatesEnabled: initialProfile.bookingUpdatesEnabled,
    caregiverMessagesEnabled: initialProfile.caregiverMessagesEnabled,
    newsletterEnabled: initialProfile.newsletterEnabled,
  }));
  const [savedValues, setSavedValues] = useState<EditableProfile>(values);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [identityVerification, setIdentityVerification] = useState(initialProfile.identityVerification);
  const [documentBusy, setDocumentBusy] = useState<VerificationDocumentType | "submit" | "">("");
  const [verificationError, setVerificationError] = useState("");
  const [verificationSuccess, setVerificationSuccess] = useState("");
  const isDirty = JSON.stringify(values) !== JSON.stringify(savedValues);

  useEffect(() => {
    if (!isDirty) return;
    const confirmNavigation = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const confirmInternalNavigation = (event: globalThis.MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === "_blank" || anchor.hasAttribute("download")) return;
      const destination = new URL(anchor.href, window.location.href);
      if (destination.href === window.location.href) return;
      if (!window.confirm("You have unsaved changes. Leave this page and discard them?")) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    window.addEventListener("beforeunload", confirmNavigation);
    document.addEventListener("click", confirmInternalNavigation, true);
    return () => {
      window.removeEventListener("beforeunload", confirmNavigation);
      document.removeEventListener("click", confirmInternalNavigation, true);
    };
  }, [isDirty]);

  function setField<K extends keyof EditableProfile>(key: K, value: EditableProfile[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    setError("");
    setSuccess("");
  }

  function cancelChanges() {
    if (isDirty && !window.confirm("Discard your unsaved profile changes?")) return;
    router.push("/owner/profile");
  }

  function validate() {
    if (!values.fullName.trim()) return "Please enter your full name.";
    if (values.fullName.trim().length > 200) return "Full name must be 200 characters or fewer.";
    if (values.phone && !/^[+0-9()\-\s]{7,20}$/.test(values.phone.trim())) return "Enter a valid phone number.";
    if (values.city.length > 100) return "City / Region must be 100 characters or fewer.";
    if (values.address.length > 255) return "Residential address must be 255 characters or fewer.";
    if (values.emergencyContact.length > 50) return "Emergency contact must be 50 characters or fewer.";
    if (values.bio.length > 1000) return "About me must be 1,000 characters or fewer.";
    return "";
  }

  async function saveChanges(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    const validationError = validate();
    if (validationError) {
      setError(validationError);
      return;
    }
    if (!isDirty || isSaving) return;

    setIsSaving(true);
    try {
      const response = await fetch("/api/owner/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.profile) {
        throw new Error(payload?.message || "Unable to save your profile right now.");
      }

      const saved: EditableProfile = {
        fullName: payload.profile.fullName,
        phone: payload.profile.phone,
        city: payload.profile.city,
        address: payload.profile.address,
        emergencyContact: payload.profile.emergencyContact,
        bio: payload.profile.bio,
        bookingUpdatesEnabled: payload.profile.preferences.bookingUpdatesEnabled,
        caregiverMessagesEnabled: payload.profile.preferences.caregiverMessagesEnabled,
        newsletterEnabled: payload.profile.preferences.newsletterEnabled,
      };
      setSavedValues(saved);
      setValues(saved);
      setSuccess("Your profile has been saved.");
      await new Promise((resolve) => window.setTimeout(resolve, 800));
      router.push("/owner/profile");
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : "Unable to save your profile right now.");
    } finally {
      setIsSaving(false);
    }
  }

  async function uploadVerificationDocument(type: VerificationDocumentType, file: File | null) {
    if (!file) return;
    setVerificationError("");
    setVerificationSuccess("");
    setDocumentBusy(type);
    try {
      const formData = new FormData();
      formData.set("file", file);
      const response = await fetch(`/api/owner/profile/verification/documents/${type}`, { method: "PUT", body: formData });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.verification) {
        throw new Error(payload?.message || "Unable to upload this document.");
      }
      setIdentityVerification(payload.verification);
      setVerificationSuccess("Document saved securely. Submit all three documents when ready.");
    } catch (uploadError) {
      setVerificationError(uploadError instanceof Error ? uploadError.message : "Unable to upload this document.");
    } finally {
      setDocumentBusy("");
    }
  }

  async function removeVerificationDocument(type: VerificationDocumentType) {
    setVerificationError("");
    setVerificationSuccess("");
    setDocumentBusy(type);
    try {
      const response = await fetch(`/api/owner/profile/verification/documents/${type}`, { method: "DELETE" });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.verification) {
        throw new Error(payload?.message || "Unable to remove this document.");
      }
      setIdentityVerification(payload.verification);
      setVerificationSuccess("Document removed.");
    } catch (removeError) {
      setVerificationError(removeError instanceof Error ? removeError.message : "Unable to remove this document.");
    } finally {
      setDocumentBusy("");
    }
  }

  async function submitVerification() {
    setVerificationError("");
    setVerificationSuccess("");
    setDocumentBusy("submit");
    try {
      const response = await fetch("/api/owner/profile/verification", { method: "POST" });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.verification) {
        throw new Error(payload?.message || "Unable to submit your documents.");
      }
      setIdentityVerification(payload.verification);
      setVerificationSuccess("Your documents were submitted for admin review.");
      router.refresh();
    } catch (submitError) {
      setVerificationError(submitError instanceof Error ? submitError.message : "Unable to submit your documents.");
    } finally {
      setDocumentBusy("");
    }
  }

  const { email, emailVerified, memberSince, pets } = initialProfile;
  const canEditDocuments = identityVerification.status === "not_submitted" || identityVerification.status === "rejected";

  return (
    <main className={profile.page}>
      <div className={profile.content}>
        <header className={styles.pageHeading}><div className={profile.heading}><Link href="/owner/profile" className={styles.back} aria-label="Back to profile"><ArrowLeft size={20} /></Link><h1>Edit profile</h1></div></header>

        <section className={profile.identity} aria-label="Profile summary">
          <div className={profile.person}>
            <span className={profile.avatar} aria-hidden="true">{initials(values.fullName)}</span>
            <div>
              <h2>{values.fullName.trim() || "Pet Owner"}</h2>
              <span className={profile.badge} data-tone={emailVerified ? "success" : "warning"}>
                {emailVerified ? "Email verified" : "Email not verified"}
              </span>
            </div>
          </div>
          {memberSince !== "Not available" && (
            <p className={profile.member}><CalendarDays size={17} /> Member since {memberSince}</p>
          )}
        </section>

        <form className={styles.form} onSubmit={saveChanges} noValidate>
          <fieldset className={profile.columns} disabled={isSaving} aria-label="Editable profile details">
            <div className={profile.stack}>
              <section className={profile.panel}>
                <h2><UserRound size={19} /> Personal information</h2>
                <div className={styles.fields}>
                  <Field label="Full name" name="fullName" value={values.fullName} onChange={(value) => setField("fullName", value)}
                    maxLength={200} required autoComplete="name" />
                  <label>
                    <span>Email address</span>
                    <input className={styles.input} name="email" type="email" value={email} readOnly aria-describedby="email-readonly-note" />
                    <small id="email-readonly-note">Changing your email requires separate verification.</small>
                  </label>
                  <Field label="Phone number" name="phone" value={values.phone} onChange={(value) => setField("phone", value)}
                    type="tel" maxLength={20} autoComplete="tel" />
                  <Field label="City / region" name="city" value={values.city} onChange={(value) => setField("city", value)}
                    maxLength={100} autoComplete="address-level2" />
                  <Field label="Residential address" name="address" value={values.address} onChange={(value) => setField("address", value)}
                    maxLength={255} autoComplete="street-address" className={styles.wide} />
                  <label className={styles.wide}>
                    <span>About me</span>
                    <textarea className={styles.input} name="bio" value={values.bio} onChange={(event) => setField("bio", event.target.value)}
                      rows={3} maxLength={1000} aria-describedby="bio-character-count" />
                    <small id="bio-character-count" className={styles.characterCount}>{values.bio.length} / 1,000 characters</small>
                  </label>
                </div>
              </section>

              <section className={profile.panel}>
                <h2><Phone size={19} /> Emergency contact</h2>
                <div className={styles.fields}>
                  <Field label="Contact name and number" name="emergencyContact" value={values.emergencyContact}
                    onChange={(value) => setField("emergencyContact", value)} maxLength={50} className={styles.wide} />
                </div>
              </section>
            </div>

            <div className={profile.stack}>
              <section className={profile.panel}>
                <h2><Bell size={19} /> Notification preferences</h2>
                <div className={styles.preferences}>
                  {([
                    { key: "bookingUpdatesEnabled", title: "Booking updates & check-ins", description: "In-app booking notifications." },
                    { key: "caregiverMessagesEnabled", title: "Caregiver messages", description: "In-app message notifications." },
                    { key: "newsletterEnabled", title: "Newsletter & seasonal care tips", description: "Your preference is saved. Newsletter delivery is currently unavailable." },
                  ] as const).map(({ key, title, description }) => (
                    <div key={key}>
                      <div><strong>{title}</strong><small>{description}</small></div>
                      <PreferenceSwitch label={title} checked={values[key]} onChange={(checked) => setField(key, checked)} />
                    </div>
                  ))}
                </div>
              </section>

              <section className={profile.panel}>
                <div className={profile.panelHead}>
                  <h2><PawPrint size={19} /> My pets <span className={profile.count}>{pets.length}</span></h2>
                  <Link href="/owner/pets" className={profile.textLink}>View all <ArrowRight size={15} /></Link>
                </div>
                {pets.length ? (
                  <ul className={profile.pets}>
                    {pets.slice(0, 4).map((pet) => (
                      <li key={pet.id}>
                        <Link href={`/owner/pets/${pet.id}`}>
                          <span className={profile.petPhoto}>
                            {pet.photo ? <Image src={pet.photo} alt="" fill unoptimized /> : <PawPrint size={19} />}
                          </span>
                          <span>
                            <strong>{pet.name}</strong>
                            <small>{[pet.species || "Pet", pet.breed, pet.age == null ? null : `${pet.age} ${pet.age === 1 ? "year" : "years"} old`].filter(Boolean).join(" · ")}</small>
                          </span>
                          <ChevronRight size={16} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : <p className={profile.note}>No pets registered yet.</p>}
                <Link href="/owner/pets/add" className={profile.add}><Plus size={17} /> Add a pet</Link>
              </section>
            </div>
          </fieldset>

          <section id="identity-verification" className={`${profile.panel} ${styles.verification}`} aria-busy={documentBusy !== ""}>
            <div className={profile.panelHead}>
              <h2><ShieldCheck size={19} /> Identity verification</h2>
              <span className={profile.badge} data-tone={identityVerification.status}>{verificationLabel(identityVerification.status)}</span>
            </div>
            {canEditDocuments && <p className={profile.note}>Upload all three images before submitting for verification.</p>}
            <div className={styles.documents}>
              {verificationDocuments.map(({ type, label }) => {
                const document = identityVerification.documents.find((item) => item.type === type);
                return (
                  <div key={type} className={styles.document}>
                    <div className={styles.documentHead}>
                      <span className={styles.thumbnail}>
                        {document ? <Image src={document.previewUrl} alt={`${label} preview`} fill unoptimized /> : <FileCheck2 size={20} />}
                      </span>
                      <div><strong>{label}</strong><small>{document ? "Uploaded" : "Not uploaded"}</small></div>
                      {document && canEditDocuments && (
                        <button type="button" className={styles.remove} aria-label={`Remove ${label}`}
                          disabled={documentBusy !== ""} onClick={() => void removeVerificationDocument(type)}><Trash2 size={17} /></button>
                      )}
                    </div>
                    {canEditDocuments && (
                      <label className={styles.upload} data-disabled={documentBusy !== ""}>
                        <Upload size={16} /> {documentBusy === type ? "Working…" : document ? "Replace image" : "Upload image"}
                        <input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only"
                          aria-label={`${document ? "Replace" : "Upload"} ${label}`} disabled={documentBusy !== ""}
                          onChange={(event) => {
                            void uploadVerificationDocument(type, event.target.files?.[0] ?? null);
                            event.target.value = "";
                          }} />
                      </label>
                    )}
                  </div>
                );
              })}
            </div>
            {identityVerification.status === "rejected" && identityVerification.rejectionReason && (
              <p className={styles.feedback} data-tone="error"><strong>Rejection reason</strong><br />{identityVerification.rejectionReason}</p>
            )}
            {identityVerification.status === "pending" && (
              <p className={profile.note}>Your documents are awaiting administrator review. Review tools are currently unavailable.</p>
            )}
            {identityVerification.status === "approved" && (
              <p className={profile.note}>Your identity verification was approved by an administrator.</p>
            )}
            {canEditDocuments && (
              <button type="button" className={`${profile.primary} ${styles.submitVerification}`} onClick={() => void submitVerification()}
                disabled={documentBusy !== "" || identityVerification.documents.length !== verificationDocuments.length}>
                {documentBusy === "submit" ? "Submitting…" : "Submit for verification"}
              </button>
            )}
            {verificationError && <p role="alert" className={styles.feedback} data-tone="error">{verificationError}</p>}
            {verificationSuccess && <p role="status" className={styles.feedback}>{verificationSuccess}</p>}
          </section>

          <footer className={styles.footer}>
            {error && <p role="alert" className={styles.feedback} data-tone="error">{error}</p>}
            {success && <p role="status" className={styles.feedback}>{success}</p>}
            <div className={styles.footerRow}>
              <span className={styles.saveState}>{isSaving ? "Saving profile…" : isDirty ? "Unsaved changes" : "No unsaved changes"}</span>
              <div className={styles.buttons}>
                <button type="button" className={styles.cancel} onClick={cancelChanges} disabled={isSaving}>Cancel</button>
                <button type="submit" className={profile.primary} disabled={isSaving || !isDirty}>
                  <Save size={17} /> Save changes
                </button>
              </div>
            </div>
          </footer>
        </form>
      </div>
    </main>
  );
}
