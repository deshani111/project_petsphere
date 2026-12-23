"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  ShieldCheck,
  LockKeyhole,
  UserRound,
  MapPin,
  Phone,
  Mail,
  Upload,
  AlertCircle,
  Briefcase,
  Bell,
} from "lucide-react";
import styles from "./edit.module.css";

const emptyProfile = {
  fullName: "",
  email: "",
  phone: "",
  city: "",
  address: "",
  bio: "",
  professionalTitle: "",
  notificationsEnabled: true,
  profileImage: "",
};

const documentTypes = [
  {
    type: "nic_front",
    label: "NIC Front",
    description: "Upload the front side of your national identity card.",
    button: "Upload Front",
  },
  {
    type: "nic_back",
    label: "NIC Back",
    description: "Upload the back side of your national identity card.",
    button: "Upload Back",
  },
  {
    type: "selfie_with_nic",
    label: "Selfie with NIC",
    description: "Upload a clear photo of yourself holding your NIC.",
    button: "Upload Selfie",
  },
];

export default function EditProfilePage() {
  const [data, setData] = useState(emptyProfile);
  const [services, setServices] = useState([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const [verificationStatus, setVerificationStatus] = useState("Not Submitted");
  const [documents, setDocuments] = useState({});
  const [documentFiles, setDocumentFiles] = useState({});
  const [documentErrors, setDocumentErrors] = useState({});
  const [profileImageFile, setProfileImageFile] = useState(null);
  const [profileImagePreview, setProfileImagePreview] = useState("");

  const docInputRefs = useRef({});
  const profileImageInputRef = useRef(null);

  useEffect(() => {
    fetch("/api/sitter/profile", { cache: "no-store" })
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) {
          throw new Error(body.error || body.message || "Unable to load your profile.");
        }
        return body;
      })
      .then((d) => {
        if (!d.profile) throw new Error("Missing profile");
        setData({
          fullName: d.profile.fullName || "",
          email: d.profile.email || "",
          phone: d.profile.phone || "",
          city: d.profile.serviceArea || "",
          address: d.profile.address || "",
          bio: d.profile.bio || "",
          professionalTitle: d.profile.professionalTitle || "Pet Sitter",
          notificationsEnabled: d.profile.notificationsEnabled !== false,
          profileImage: d.profile.profileImage || "",
        });
        setProfileImagePreview(d.profile.profileImage || "");
        setServices(d.profile.services || []);
        setVerificationStatus(d.profile.verificationStatus || "Not Submitted");
        setDocuments(
          Object.fromEntries(
            (d.profile.documents || []).map((document) => [
              document.type,
              { url: document.url, preview: document.url },
            ])
          )
        );
        setLoaded(true);
      })
      .catch(() => {
        setError("Unable to load your profile.");
      });
  }, []);

  const change = (key, value) => setData((current) => ({ ...current, [key]: value }));

  function selectDocument(type, file) {
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setDocumentErrors((current) => ({
        ...current,
        [type]: "Please upload a JPG, PNG, or WEBP image.",
      }));
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setDocumentErrors((current) => ({
        ...current,
        [type]: "Image must be under 5MB.",
      }));
      return;
    }

    setDocumentErrors((current) => ({ ...current, [type]: "" }));
    setDocumentFiles((current) => ({ ...current, [type]: file }));
    setDocuments((current) => ({
      ...current,
      [type]: { url: current[type]?.url, preview: URL.createObjectURL(file) },
    }));
  }

  function selectProfileImage(file) {
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setError("Please upload a JPG, PNG, or WEBP profile image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError("Profile image must be under 5MB.");
      return;
    }
    setError("");
    setProfileImageFile(file);
    setProfileImagePreview(URL.createObjectURL(file));
  }

  async function handleSave() {
    const names = data.fullName.trim().split(/\s+/);

    if (names.length < 2) {
      setError("Please enter your first and last name.");
      return;
    }

    if (!data.professionalTitle.trim()) {
      setError("Please enter your professional title.");
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(data.email)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (data.phone && !/^[+0-9()\-\s]{8,20}$/.test(data.phone)) {
      setError("Please enter a valid phone number.");
      return;
    }

    const isSubmittingVerification = Object.keys(documentFiles).length > 0;
    const hasAllDocuments = documentTypes.every(
      ({ type }) => documentFiles[type] || documents[type]?.url
    );

    if (isSubmittingVerification && !hasAllDocuments) {
      setError("Please upload NIC Front, NIC Back, and Selfie with NIC before submitting verification.");
      return;
    }

    setSaving(true);
    setError("");

    const form = new FormData();
    form.append("firstName", names.shift());
    form.append("lastName", names.join(" "));
    form.append("email", data.email);
    form.append("phone", data.phone);
    form.append("address", data.address);
    form.append("serviceArea", data.city);
    form.append("bio", data.bio);
    form.append("professionalTitle", data.professionalTitle);
    form.append("notificationsEnabled", String(data.notificationsEnabled));
    if (profileImageFile) form.append("profileImage", profileImageFile);

    documentTypes.forEach(({ type }) => {
      if (documentFiles[type]) form.append(type, documentFiles[type]);
    });

    try {
      const response = await fetch("/api/sitter/profile", {
        method: "PATCH",
        body: form,
      });
      const result = await response.json();
      if (!response.ok) {
        setError(result.error || result.message || "Unable to save your profile.");
        return;
      }
      location.assign("/sitter/Profile");
    } catch {
      setError("Unable to save your profile. Please check your connection and try again.");
    } finally {
      setSaving(false);
    }
  }

  if (!loaded) return <div className={styles.page}>
    {error ? <div className={styles.errorBanner} role="alert">{error}
      <button className={styles.cancelLink} onClick={() => window.location.reload()}>Retry</button>
    </div> : <p role="status">Loading profile…</p>}
  </div>;

  const isVerified = verificationStatus === "Verified";

  return (
    <div className={styles.page}>
      <div className={styles.content}>
        {/* Header */}
        <header className={styles.headerBar}>
          <div className={styles.headerLeft}>
            <Link
              href="/sitter/Profile"
              className={styles.backBtn}
              title="Return to profile"
              aria-label="Back to profile"
            >
              <ArrowLeft size={16} />
            </Link>
            <div>
              <h1 className={styles.headerTitle}>Edit profile</h1>
            </div>
          </div>

        </header>

        {/* Photo Upload Area */}
        <div className={styles.avatarSection}>
          <div className={styles.avatarContainer}>
            {profileImagePreview ? (
              <img src={profileImagePreview} alt="Profile preview" className={styles.avatarImage} />
            ) : (data.fullName.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join("").toUpperCase() || "PS")}
          </div>
          <div className={styles.avatarMeta}>
            <strong>{data.fullName || "Your profile"}</strong>
            <div className={styles.avatarActions}>
              <button
                type="button"
                className={styles.uploadPhotoBtn}
                onClick={() => profileImageInputRef.current?.click()}
              >
                <Camera size={14} />
                {profileImagePreview ? "Change photo" : "Add photo"}
              </button>
            </div>
            <p className={styles.avatarHint}>
              JPG, PNG or WebP. Maximum file size 5MB.
            </p>
            <input
              ref={profileImageInputRef}
              className={styles.hiddenInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(e) => selectProfileImage(e.target.files?.[0])}
            />
          </div>
          <div className={styles.headerRight}>
            <span
              className={`${styles.statusBadge} ${
                isVerified ? styles.statusVerified : styles.statusPending
              }`}
            >
              <span className={styles.statusDot} />
              {isVerified ? "Verified" : verificationStatus}
            </span>
          </div>
        </div>

        <div className={styles.formLayout}>
          {/* Main Left Column */}
          <div className={styles.mainColumn}>
            {/* Basic Info & Photo Panel */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div className={styles.panelTitleWrap}>
                  <div className={styles.panelIcon}>
                    <UserRound size={16} />
                  </div>
                  <div>
                    <h2 className={styles.panelTitle}>Personal details</h2>
                    <p className={styles.panelSubtitle}>
                      Fields marked * are required.
                    </p>
                  </div>
                </div>
              </div>

              {/* Input Fields Grid */}
              <div className={styles.formGrid}>
                <div className={styles.field}>
                  <label htmlFor="fullName" className={styles.fieldLabel}>
                    Full Name <span className={styles.requiredAsterisk}>*</span>
                  </label>
                  <input
                    type="text"
                    className={styles.textInput}
                    placeholder="e.g. Jane Doe"
                    id="fullName" required value={data.fullName}
                    onChange={(e) => change("fullName", e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="professionalTitle" className={styles.fieldLabel}>
                    Professional Title <span className={styles.requiredAsterisk}>*</span>
                  </label>
                  <input
                    type="text"
                    className={styles.textInput}
                    placeholder="e.g. Certified Dog Walker & Pet Sitter"
                    id="professionalTitle" required value={data.professionalTitle}
                    onChange={(e) => change("professionalTitle", e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <label htmlFor="email" className={styles.fieldLabel}>
                    Email Address <span className={styles.requiredAsterisk}>*</span>
                  </label>
                  <div className={styles.inputWrapper}>
                    <Mail size={14} className={styles.inputIcon} />
                    <input
                      type="email"
                      className={`${styles.textInput} ${styles.hasIcon}`}
                      placeholder="your.email@example.com"
                      id="email" required value={data.email}
                      onChange={(e) => change("email", e.target.value)}
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <label htmlFor="phone" className={styles.fieldLabel}>Phone Number</label>
                  <div className={styles.inputWrapper}>
                    <Phone size={14} className={styles.inputIcon} />
                    <input
                      type="tel"
                      className={`${styles.textInput} ${styles.hasIcon}`}
                      placeholder="+94 77 123 4567"
                      id="phone" value={data.phone}
                      onChange={(e) => change("phone", e.target.value)}
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <label htmlFor="city" className={styles.fieldLabel}>City / Service Area</label>
                  <div className={styles.inputWrapper}>
                    <MapPin size={14} className={styles.inputIcon} />
                    <input
                      type="text"
                      className={`${styles.textInput} ${styles.hasIcon}`}
                      placeholder="e.g. Colombo, Kandy, Galle"
                      id="city" value={data.city}
                      onChange={(e) => change("city", e.target.value)}
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <label htmlFor="address" className={styles.fieldLabel}>Physical Address</label>
                  <input
                    type="text"
                    className={styles.textInput}
                    placeholder="Street address or residential area"
                    id="address" value={data.address}
                    onChange={(e) => change("address", e.target.value)}
                  />
                </div>
              </div>
            </section>

            {/* Bio / About Panel */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div className={styles.panelTitleWrap}>
                  <div className={styles.panelIcon}>
                    <Briefcase size={16} />
                  </div>
                  <div>
                    <h2 className={styles.panelTitle}>About me</h2>
                    <p className={styles.panelSubtitle}>
                      Introduce your background, pet care qualifications, and daily routine.
                    </p>
                  </div>
                </div>
              </div>

              <div className={styles.field}>
                <textarea aria-label="About me"
                  className={styles.textarea}
                  rows={5}
                  maxLength={2000}
                  placeholder="Share your pet-care experience, training, and what makes your care special..."
                  value={data.bio}
                  onChange={(e) => change("bio", e.target.value)}
                />
                <div className={styles.charCount}>
                  {data.bio.length} / 2000 characters
                </div>
              </div>
            </section>

            {/* Identity verification Panel */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div className={styles.panelTitleWrap}>
                  <div className={styles.panelIcon}>
                    <ShieldCheck size={16} />
                  </div>
                  <div>
                    <h2 className={styles.panelTitle}>Identity Verification</h2>
                    <p className={styles.panelSubtitle}>
                      Provide all three images for verification. JPG, PNG or WebP, up to 5 MB each.
                    </p>
                  </div>
                </div>
              </div>

              <div className={styles.verificationGrid}>
                {documentTypes.map((doc) => {
                  const currentDoc = documents[doc.type];
                  const hasPreview = Boolean(currentDoc?.preview);
                  const errorMsg = documentErrors[doc.type];

                  return (
                    <div key={doc.type} className={styles.docCard}>
                      <h3 className={styles.docTitle}>{doc.label}</h3>
                      <p className={styles.docDesc}>{doc.description}</p>

                      <input
                        ref={(node) => {
                          docInputRefs.current[doc.type] = node;
                        }}
                        className={styles.hiddenInput}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => selectDocument(doc.type, e.target.files?.[0])}
                      />

                      {hasPreview ? (
                        <div className={styles.previewContainer}>
                          <img
                            src={currentDoc.preview}
                            alt={`${doc.label} preview`}
                            className={styles.previewImg}
                          />
                          <button
                            type="button"
                            className={styles.changePhotoOverlay}
                            aria-label={`Change ${doc.label}`}
                            onClick={() => docInputRefs.current[doc.type]?.click()}
                          >
                            <Camera size={12} />
                            Change
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className={styles.docUploadBox}
                          onClick={() => docInputRefs.current[doc.type]?.click()}
                        >
                          <Upload size={16} />
                          <span>{doc.button}</span>
                        </button>
                      )}

                      {errorMsg && <p role="alert" className={styles.docError}>{errorMsg}</p>}
                    </div>
                  );
                })}
              </div>

              <div className={styles.privacyNote}>
                <LockKeyhole size={14} style={{ flexShrink: 0 }} />
                <span>
                  Identification documents are stored securely and only reviewed by authorized administrators.
                </span>
              </div>
            </section>
          </div>

          {/* Right Side Column */}
          <div className={styles.sideColumn}>
            {/* Active services Card */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 className={styles.panelTitle}>Active Services</h2>
                  <p className={styles.panelSubtitle}>
                    Services currently listed on your public profile.
                  </p>
                </div>
              </div>

              {services.length > 0 ? (
                <div className={styles.tagsList}>
                  {services.map((service) => (
                    <span key={service} className={styles.serviceTag}>
                      {service}
                    </span>
                  ))}
                </div>
              ) : (
                <p style={{ fontSize: 13, color: "#7a6e70", margin: "6px 0 12px" }}>
                  No services configured yet.
                </p>
              )}

              <div style={{ marginTop: 16 }}>
                <Link href="/sitter/services" className={styles.manageServicesLink}>
                  Manage services and pricing
                </Link>
              </div>
            </section>

            {/* Notification Preferences Card */}
            <section className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h2 className={styles.panelTitle}>Preferences</h2>
                  <p className={styles.panelSubtitle}>
                    Account alerts and communications.
                  </p>
                </div>
              </div>

              <div
                className={styles.preferenceRow}
                onClick={() => change("notificationsEnabled", !data.notificationsEnabled)}
                role="switch"
                aria-checked={data.notificationsEnabled}
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    change("notificationsEnabled", !data.notificationsEnabled);
                  }
                }}
              >
                <div className={styles.preferenceInfo}>
                  <span className={styles.preferenceTitle}><Bell size={16} /> Booking alerts</span>
                  <span className={styles.preferenceDesc}>
                    Receive alerts when clients send new booking requests.
                  </span>
                </div>
                <div
                  className={`${styles.toggleTrack} ${
                    data.notificationsEnabled ? styles.toggleActive : ""
                  }`}
                >
                  <div className={styles.toggleThumb} />
                </div>
              </div>
            </section>

          </div>
        </div>
        <footer className={styles.sticky}>
          {error && (
            <div className={styles.errorBanner} role="alert">
          <AlertCircle size={16} />
          <span>{error}</span>
            </div>
          )}

          {/* Save / Cancel Footer Panel */}
          <div className={styles.formFooter}>
            <Link href="/sitter/Profile" className={styles.cancelLink}>
              Cancel
            </Link>
            <button
              type="button"
              className={styles.saveBtn}
              onClick={handleSave}
              disabled={!loaded || saving}
            >
              <Check size={16} /> {saving ? "Saving…" : "Save changes"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}

