"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  AlertCircle, ArrowUpRight, Bell, CheckCircle, Clock, Edit3, FileCheck,
  Mail, MapPin, PawPrint, Phone, ShieldCheck, Star, Wallet,
} from "lucide-react";
import styles from "./profile.module.css";
import { ModalDialog } from "../../../components/shared/modal-dialog";
import { SkeletonPage } from "../../../components/shared/skeleton";
import { PetAcceptanceSettings } from "../../../components/bookings/pet-acceptance-settings";

const fallbackProfile = {
  fullName: "Your profile",
  professionalTitle: "Pet Sitter",
  email: "",
  phone: "",
  serviceArea: "",
  address: "",
  bio: "",
  notificationsEnabled: true,
  isVerified: false,
  verificationStatus: "Loading",
  experienceYears: 0,
  avgRating: null,
  reviewCount: 0,
  earningTotal: 0,
  services: [],
  documents: [],
  stats: {
    serviceCount: 0,
    documentCount: 0,
    verificationCompletion: 0,
    profileCompleteness: 0,
  },
};

const money = (value) =>
  `Rs. ${Number(value || 0).toLocaleString("en-LK", { minimumFractionDigits: 2 })}`;

export default function SitterProfilePage() {
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [savingPreference, setSavingPreference] = useState(false);
  const [error, setError] = useState("");
  const [selectedDocument, setSelectedDocument] = useState(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    fetch("/api/sitter/profile", { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) {
          throw new Error(body.error || body.message || "Unable to load your profile.");
        }
        return body.profile || body.data || body;
      })
      .then((result) => {
        if (!result) throw new Error("Unable to load your profile.");
        if (mounted) {
          setProfile({ ...fallbackProfile, ...result });
        }
      })
      .catch((err) => {
        if (mounted && err.name !== "AbortError") {
          setError(err.message || "Unable to load your profile.");
        }
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });

    return () => {
      mounted = false;
      controller.abort();
    };
  }, [reloadKey]);

  function retryProfile() {
    setLoading(true);
    setError("");
    setReloadKey((key) => key + 1);
  }

  async function toggleNotifications() {
    if (savingPreference) return;

    const nextValue = !profile.notificationsEnabled;
    setSavingPreference(true);
    setError("");
    setProfile((current) => ({ ...current, notificationsEnabled: nextValue }));

    try {
      const response = await fetch("/api/sitter/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ notificationsEnabled: nextValue }),
      });
      const body = await response.json();

      if (!response.ok) {
        throw new Error(body.error || body.message || "Unable to update preferences.");
      }

      if (body.profile || body.data) {
        setProfile({ ...fallbackProfile, ...(body.profile || body.data) });
      }
    } catch (err) {
      setProfile((current) => ({ ...current, notificationsEnabled: !nextValue }));
      setError(err.message || "Unable to update preferences.");
    } finally {
      setSavingPreference(false);
    }
  }

  if (loading) return <SkeletonPage variant="profile" />;

  if (!profile) return (
    <div className={styles.page}>
      <div className={styles.error} role="alert">
        <AlertCircle size={18} /> {error || "Unable to load your profile."}
        <button className={styles.secondary} onClick={retryProfile}>Retry</button>
      </div>
    </div>
  );

  const completion = Math.max(0, Math.min(100, profile.stats?.profileCompleteness ?? 0));
  const isVerified = profile.isVerified || profile.verificationStatus === "Verified";

  const metrics = [
    [PawPrint, "Active services", profile.stats?.serviceCount ?? profile.services?.length ?? 0],
    [Clock, "Experience", profile.experienceYears + (profile.experienceYears === 1 ? " year" : " years")],
    [Star, "Client rating", profile.reviewCount && profile.avgRating != null
      ? Number(profile.avgRating).toFixed(1) + " (" + profile.reviewCount + (profile.reviewCount === 1 ? " review)" : " reviews)") : "No reviews yet"],
    [Wallet, "Total earnings", money(profile.earningTotal)],
  ];

  return (
    <div className={styles.page}>
      <div className={styles.content}>
        <header className={styles.row}>
          <h1>My profile</h1>
          <Link href="/sitter/Profile/edit" className={styles.primary}><Edit3 size={16} /> Edit profile</Link>
        </header>

        <section className={styles.overview} aria-label="Sitter overview">
          <div className={styles.banner}>
            <div className={styles.avatar}>
              {profile.profileImage ? <img src={profile.profileImage} alt="" /> : initials(profile.fullName)}
            </div>
            <div className={styles.identity}>
              <div className={styles.name}>
                <h2>{profile.fullName || "Your profile"}</h2>
                <span data-verified={isVerified}>
                  {isVerified ? <ShieldCheck size={15} /> : <Clock size={14} />}
                  {isVerified ? "Verified" : profile.verificationStatus === "Not Submitted" ? "Verification incomplete" : "Verification pending"}
                </span>
              </div>
              <p>{profile.professionalTitle || "Pet sitter"}</p>
              <p><MapPin size={15} /> {profile.serviceArea || "No service area set"}</p>
            </div>
            <div className={styles.progress}>
              <div style={{ "--progress": completion + "%" }}><strong>{completion}%</strong></div>
              <span>Profile completion</span>
            </div>
          </div>
          <dl className={styles.metrics}>
            {metrics.map(([Icon, label, value]) => (
              <div key={label}>
                <dt><i><Icon size={18} /></i>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        <div className={styles.columns}>
          <div className={styles.column}>
            <section className={styles.panel}>
              <h2>About me</h2>
              <p className={styles.bio}>{profile.bio || "Add a bio to tell pet owners about your experience and care routine."}</p>
              <div className={styles.row}>
                <h2>Services offered</h2>
                <Link className={styles.secondary} href="/sitter/services">Manage services <ArrowUpRight size={15} /></Link>
              </div>
              {profile.services?.length ? (
                <ul className={styles.tags}>
                  {profile.services.map(service => <li key={service}><PawPrint size={14} /> {service}</li>)}
                </ul>
              ) : <p>No active services yet.</p>}
            </section>
            <div className={styles.pets}><PetAcceptanceSettings /></div>
          </div>

          <div className={styles.column}>
            <section className={styles.panel}>
              <h2>Contact details</h2>
              <dl className={styles.contact}>
                {[[Mail, "Email address", profile.email], [Phone, "Phone number", profile.phone], [MapPin, "Address", profile.address]].map(([Icon, label, value]) => (
                  <div key={label}><dt><Icon size={16} />{label}</dt><dd>{value || "Not set"}</dd></div>
                ))}
              </dl>
              <button type="button" role="switch" aria-label="Booking alerts" aria-checked={profile.notificationsEnabled}
                disabled={savingPreference} onClick={toggleNotifications} className={styles.alerts}>
                <Bell size={18} /> Booking alerts <span />
              </button>
              {error && <p className={styles.error} role="alert">{error}</p>}
            </section>

            <section className={styles.panel}>
              <div className={styles.row}>
                <h2>Identity documents</h2>
                <Link href="/sitter/Profile/edit" className={styles.secondary}>Upload <ArrowUpRight size={15} /></Link>
              </div>
              {["nic_front", "nic_back", "selfie_with_nic"].map(type => {
                const doc = profile.documents?.find(item => item.type === type);
                return (
                  <button key={type} className={styles.document} disabled={!doc?.url}
                    aria-haspopup="dialog" onClick={() => setSelectedDocument(doc)}>
                    <FileCheck size={19} />
                    <span>{labelFromType(type)}
                      <small>{doc?.url ? doc.submittedAt ? new Date(doc.submittedAt).toLocaleDateString("en-GB", { dateStyle: "medium" }) : "Uploaded" : "Not uploaded"}</small>
                    </span>
                    {doc?.url && <CheckCircle size={17} />}
                  </button>
                );
              })}
            </section>
          </div>
        </div>
      </div>

      {/* Modal Dialog for Document Inspection */}
      <ModalDialog
        open={Boolean(selectedDocument)}
        title={selectedDocument ? labelFromType(selectedDocument.type) : "Document Preview"}
        onClose={() => setSelectedDocument(null)}
      >
        {selectedDocument && (
          <div>
            <p style={{ margin: "0 0 12px", fontSize: 13, color: "#6a5d5f" }}>
              {selectedDocument.submittedAt
                ? `Submitted on ${new Date(selectedDocument.submittedAt).toLocaleDateString("en-LK", { dateStyle: "long" })}`
                : "Submitted verification document"}
            </p>
            <div className={styles.modalPreview}>
              {selectedDocument.url ? (
                <img
                  src={selectedDocument.url}
                  alt={`${labelFromType(selectedDocument.type)} full view`}
                />
              ) : (
                <p>No preview available.</p>
              )}
            </div>
          </div>
        )}
      </ModalDialog>
    </div>
  );
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return "PS";
  return parts
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

function labelFromType(type) {
  if (type === "nic_front") return "NIC Front";
  if (type === "nic_back") return "NIC Back";
  if (type === "selfie_with_nic") return "Selfie with NIC";
  return type || "Document";
}

