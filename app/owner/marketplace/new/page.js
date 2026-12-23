"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import styles from "./page.module.css";

const initialForm = {
  type: "Dog",
  name: "",
  breed: "",
  age: "",
  ageMonths: "",
  gender: "",
  description: "",
  price: "",
  location: "",
};

function splitAge(age) {
  const value = String(age || "").trim();
  const match = value.match(/^(?:(\d+)\s*years?)?\s*(?:(\d+)\s*months?)?$/i);
  if (!match || (!match[1] && !match[2])) return { years: value, months: "" };
  return { years: match[1] || "", months: match[2] || "" };
}

function formatAge(years, months) {
  const parts = [];
  if (years) parts.push(`${years} ${years === "1" ? "year" : "years"}`);
  if (months) parts.push(`${months} ${months === "1" ? "month" : "months"}`);
  return parts.join(" ");
}

export default function NewMarketplaceAdPage() {
  const searchParams = useSearchParams();
  const editId = searchParams.get("edit");
  const [form, setForm] = useState(initialForm);
  const [photos, setPhotos] = useState([]);
  const [care, setCare] = useState({
    vaccinated: false,
    microchipped: false,
    houseTrained: false,
    goodWithChildren: false,
    goodWithOtherPets: false,
    specialCareNeeded: false,
  });
  const [confirmed, setConfirmed] = useState({});
  const [notice, setNotice] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [errors, setErrors] = useState({});
  const [editLoading, setEditLoading] = useState(Boolean(editId));
  const [successAdId, setSuccessAdId] = useState("");
  const [retryAvailable, setRetryAvailable] = useState(false);
  const submissionKey = useRef(null);
  useEffect(() => {
    if (!editId) {
      try {
        const saved = JSON.parse(window.localStorage.getItem("petsphere-marketplace-draft") || "null");
        if (saved?.form || saved?.care) setTimeout(() => {
          if (saved?.form) setForm((current) => ({ ...current, ...saved.form }));
          if (saved?.care) setCare((current) => ({ ...current, ...saved.care }));
        }, 0);
      } catch { /* ignore unavailable storage */ }
    }
    if (!editId) return;
    fetch(`/api/marketplace/ads/${editId}?mode=edit`)
      .then((response) => {
        if (!response.ok) throw new Error("Could not load this ad.");
        return response.json();
      })
      .then((ad) => {
        const age = splitAge(ad.age);
        setForm((current) => ({
          ...current,
          type: ad.petType || current.type,
          name: ad.petName || "",
          breed: ad.breed || "",
          age: age.years,
          ageMonths: age.months,
          gender: ad.gender ? `${ad.gender[0].toUpperCase()}${ad.gender.slice(1)}` : "",
          description: ad.description || "",
          price: ad.price || "",
          location: ad.location || "",
        }));
        setPhotos((ad.images || []).map((url, index) => ({ name: `Existing photo ${index + 1}`, url, file: null, existing: true })));
        if (ad.care) setCare(ad.care);
      })
      .catch((error) => setNotice(`${error.message} You can retry by refreshing the page.`))
      .finally(() => setEditLoading(false));
  }, [editId]);

  useEffect(() => {
    const handleBeforeUnload = (event) => {
      if (submitting || (!Object.values(form).some(Boolean) && !photos.length)) return;
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [form, photos.length, submitting]);

  const requiredFields = ["name", "breed", "age", "description", "location"];
  const completedFields = requiredFields.filter((field) => field === "age" ? form.age || form.ageMonths : form[field].trim()).length;
  const completedChecks = Object.values(confirmed).filter(Boolean).length;
  const completion = Math.round(((photos.length > 0 ? 1 : 0) + completedFields + completedChecks) / (requiredFields.length + 2) * 100);
  const checklistItems = [
    ["photos", "Add at least one cover photo", photos.length > 0],
    ["name", "Add a pet name", Boolean(form.name.trim())],
    ["breed", "Add the breed", Boolean(form.breed.trim())],
    ["age", "Add the pet's age", Boolean(form.age || form.ageMonths)],
    ["description", "Write a description", form.description.trim().length >= 20],
    ["location", "Add a location", Boolean(form.location.trim())],
    ["health", "Confirm health details are accurate", Boolean(confirmed.health)],
  ];

  useEffect(() => () => photos.filter((photo) => !photo.existing).forEach((photo) => URL.revokeObjectURL(photo.url)), [photos]);

  const update = (event) => {
    const { name, value } = event.target;
    const shouldCapitalize = name === "name" || name === "location";
    setForm((current) => ({
      ...current,
      [name]: shouldCapitalize && value ? `${value[0].toUpperCase()}${value.slice(1)}` : value,
    }));
    setErrors((current) => ({ ...current, [name]: "" }));
  };

  const addPhotoFiles = (files) => {
    setUploadError("");
    const incoming = Array.from(files || []);
    if (photos.length + incoming.length > 6) {
      setUploadError(`You can add ${Math.max(0, 6 - photos.length)} more photo${photos.length === 5 ? "" : "s"}.`);
    }
    const accepted = incoming.slice(0, 6 - photos.length).filter((file) => {
      if (!/^image\/(jpeg|png|webp)$/.test(file.type)) { setUploadError(`${file.name} is not a JPG, PNG, or WebP image.`); return false; }
      if (file.size > 5 * 1024 * 1024) { setUploadError(`${file.name} is larger than 5MB. Choose a smaller image.`); return false; }
      if (photos.some((photo) => photo.name === file.name && photo.file?.size === file.size)) { setUploadError(`${file.name} is already selected.`); return false; }
      return true;
    });
    const next = accepted.map((file) => ({ name: file.name, url: URL.createObjectURL(file), file }));
    setPhotos((current) => [...current, ...next]);
    setErrors((current) => ({ ...current, photos: "" }));
  };

  const addPhotos = (event) => {
    addPhotoFiles(event.target.files);
    event.target.value = "";
  };

  const removePhoto = (url) => {
    const removed = photos.find((photo) => photo.url === url);
    if (removed && !removed.existing) URL.revokeObjectURL(url);
    setPhotos((current) => current.filter((photo) => photo.url !== url));
  };

  const validateForm = () => {
    const nextErrors = {};
    const required = [
      ["name", "Add your pet's name."],
      ["breed", "Add the pet breed."],
      ["description", "Add a description of the pet."],
      ["location", "Add the listing location."],
    ];
    const missing = required.find(([field]) => !String(form[field] || "").trim());
    if (missing) nextErrors[missing[0]] = missing[1];
    if (!form.age && !form.ageMonths) nextErrors.age = "Add the pet's age.";
    if (!form.gender) nextErrors.gender = "Select the pet's gender.";
    if (form.description.trim().length < 20) nextErrors.description = "Use at least 20 characters.";
    if (care.specialCareNeeded && form.description.trim().length < 40) nextErrors.description = "Describe the special care this pet needs.";
    if (form.price !== "" && (!Number.isFinite(Number(form.price)) || Number(form.price) < 0)) nextErrors.price = "Enter a valid non-negative price.";
    if (!photos.length) nextErrors.photos = "Add at least one pet photo.";
    setErrors(nextErrors);
    const first = Object.keys(nextErrors)[0];
    if (first) setTimeout(() => document.querySelector(`[name="${first}"]`)?.focus(), 0);
    return first ? nextErrors[first] : "";
  };

  const submit = async (event) => {
    event.preventDefault();
    const validationError = validateForm();
    if (validationError) {
      setNotice(validationError);
      return;
    }
    setSubmitting(true);
    setNotice("");
    setRetryAvailable(false);
    const body = new FormData();
    const age = formatAge(form.age, form.ageMonths);
    Object.entries(form).forEach(([key, value]) => {
      if (key !== "ageMonths") body.append(key, key === "age" ? age : value);
    });
    photos.filter((photo) => photo.file).forEach((photo) => body.append("photos", photo.file));
    Object.entries(care).forEach(([key, value]) => {
      if (value) body.append(key, "true");
    });
    try {
      if (!submissionKey.current) submissionKey.current = crypto.randomUUID();
      const response = editId
        ? await fetch(`/api/marketplace/ads/${editId}`, {
            method: "PUT",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              description: form.description,
              price: form.price,
              type: form.type,
              name: form.name,
              breed: form.breed,
              age,
              gender: form.gender,
              care,
            }),
          })
        : await fetch("/api/marketplace/ads", { method: "POST", headers: { "X-Idempotency-Key": submissionKey.current }, body });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.message || "Could not submit your ad.");
      setErrors({});
      if (editId) {
        setNotice(payload.requiresReview
          ? `Saved. Because you changed ${payload.changedSensitiveFields.join(", ")}, your ad is back in review.`
          : "Saved. Your ad is still live.");
      } else {
        setNotice(payload.message);
        setSuccessAdId(payload.adId || "");
        try { window.localStorage.removeItem("petsphere-marketplace-draft"); } catch { /* ignore unavailable storage */ }
      }
    } catch (error) {
      setNotice(error.message || "Could not submit your ad. Please try again.");
      setRetryAvailable(true);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className={styles.page}>
          <div className={styles.shell}>
        <Link href="/marketplace" className={styles.back}><span aria-hidden="true">←</span> Marketplace</Link>
        <div className={styles.headingRow}>
          <div>
            <span className={styles.eyebrow}>Marketplace</span>
            <h1>{editId ? "Edit your listing" : "Create a listing"}</h1>
          </div>
        </div>

        {editLoading ? <div className={styles.loadingState} role="status">Loading your listing…</div> : <form onSubmit={submit}>
          <div className={styles.layout}>
            <div className={styles.formColumn}>
              <section className={styles.card} aria-labelledby="photos-heading">
                <div className={styles.sectionHeading}><span className={styles.number}>01</span><div><h2 id="photos-heading">Show your pet</h2><p>Clear, recent photos help your listing stand out.</p></div><span className={styles.required}>Required</span></div>
                <p className={styles.coverHint}>The first photo becomes your cover image. Add up to six clear, recent photos.</p>
                <label className={`${styles.dropzone} ${dragActive ? styles.dragActive : ""}`} onDragEnter={(event) => { event.preventDefault(); setDragActive(true); }} onDragOver={(event) => event.preventDefault()} onDragLeave={(event) => { if (event.currentTarget === event.target) setDragActive(false); }} onDrop={(event) => { event.preventDefault(); setDragActive(false); addPhotoFiles(event.dataTransfer.files); }}>
                  <input className={styles.fileInput} type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={addPhotos} aria-label="Choose pet photos" />
                  <span className={styles.uploadIcon}>↑</span><strong>Drop photos here or <em>browse</em></strong><small>JPG, PNG or WebP · up to 6 photos</small>
                </label>
                {uploadError && <p className={styles.fieldError} role="alert">{uploadError}</p>}
                {!!photos.length && <div className={styles.photoGrid}>{photos.map((photo, index) => <div className={styles.photo} key={photo.url}><img src={photo.url} alt={`Listing photo ${index + 1}`} /><button type="button" onClick={() => removePhoto(photo.url)} aria-label={`Remove ${photo.name}`}>×</button>{index === 0 && <span>Cover</span>}</div>)}</div>}
              </section>

              <section className={styles.card} aria-labelledby="pet-heading">
                <div className={styles.sectionHeading}><span className={styles.number}>02</span><div><h2 id="pet-heading">Pet details</h2><p>Tell people a little about who they will meet.</p></div></div>
                <div className={styles.fields}>
                  <label htmlFor="pet-type">Pet type<select id="pet-type" name="type" value={form.type} onChange={update}><option>Dog</option><option>Cat</option><option>Bird</option><option>Rabbit</option><option>Other</option></select></label>
                  <label htmlFor="pet-name">Pet name<input id="pet-name" name="name" value={form.name} onChange={update} placeholder="e.g. Cooper" aria-required="true" /></label>
                  <label htmlFor="pet-breed">Breed<input id="pet-breed" name="breed" value={form.breed} onChange={update} placeholder="e.g. Golden Retriever" aria-required="true" /></label>
                  <label htmlFor="pet-age">Age<div className={styles.ageFields}><input id="pet-age" name="age" type="number" min="0" step="1" value={form.age} onChange={update} placeholder="Years" aria-label="Age in years" aria-required="true" /><select name="ageMonths" value={form.ageMonths} onChange={update} aria-label="Additional age in months"><option value="">Months</option>{Array.from({ length: 12 }, (_, month) => <option key={month} value={month}>{month} {month === 1 ? "month" : "months"}</option>)}</select></div></label>
                  <label htmlFor="pet-gender">Gender<select id="pet-gender" name="gender" value={form.gender} onChange={update} aria-required="true"><option value="">Select gender</option><option>Male</option><option>Female</option></select></label>
                  <label htmlFor="pet-location">Location<input id="pet-location" name="location" value={form.location} onChange={update} placeholder="City or town" aria-required="true" /></label>
                </div>
              </section>

              <section className={styles.card} aria-labelledby="listing-heading">
                <div className={styles.sectionHeading}><span className={styles.number}>03</span><div><h2 id="listing-heading">Listing information</h2><p>Give your ad a warm, useful introduction.</p></div></div>
                <div className={styles.fields}><label className={styles.full}>Description<textarea name="description" value={form.description} onChange={update} rows={5} maxLength={4000} placeholder="What is your pet's personality like? Include routine, training, and what kind of home would suit them best." /><small className={styles.hint}>{form.description.length}/4000 · Avoid sharing private contact details here.</small></label><label>Listing price<div className={styles.priceInput}><span>Rs.</span><input name="price" value={form.price} onChange={update} inputMode="decimal" placeholder="0.00" /></div></label></div>
              </section>

              <section className={styles.card} aria-labelledby="care-heading">
                <div className={styles.sectionHeading}><span className={styles.number}>04</span><div><h2 id="care-heading">Care &amp; wellbeing</h2><p>Set expectations before someone reaches out.</p></div></div>
                <div className={styles.checkGrid}>{[
                  ["vaccinated", "Vaccinated"],
                  ["microchipped", "Microchipped"],
                  ["houseTrained", "House trained"],
                  ["goodWithChildren", "Good with children"],
                  ["goodWithOtherPets", "Good with other pets"],
                  ["specialCareNeeded", "Special care needed"],
                ].map(([key, label]) => <label key={key}><input name={key} type="checkbox" checked={care[key]} onChange={(event) => setCare((current) => ({ ...current, [key]: event.target.checked }))} /> <span>{label}</span></label>)}</div>
              </section>
            </div>

            <aside className={styles.sidebar}>
              <div className={`${styles.card} ${styles.sticky}`}>
                <div className={styles.sideTitle}><div><span className={styles.eyebrow}>Listing checklist</span><h2>Make it complete</h2></div><span className={styles.score}>{completion}%</span></div>
                <p className={styles.sideCopy}>Complete the essentials to build confidence with potential adopters.</p>
                <div className={styles.checklist}>{checklistItems.map(([key, label, complete]) => key === "health" ? <label key={key}><input type="checkbox" checked={!!confirmed[key]} onChange={(event) => setConfirmed((current) => ({ ...current, [key]: event.target.checked }))} /><span className={complete ? styles.checked : ""}>{label}</span></label> : <div className={styles.checkItem} key={key}><span className={complete ? styles.checkMark : styles.checkEmpty} aria-hidden="true">{complete ? "✓" : ""}</span><span className={complete ? styles.checked : ""}>{label}</span></div>)}</div>
                <div className={styles.preview}><span className={styles.previewLabel}>Live preview</span><strong>{form.name || "Your pet's name"}</strong><p>{[form.type || "Pet", form.breed || "Breed", form.age ? `${form.age} years` : "Age"].join(" · ")}</p><small>{form.location || "Your location"}{form.price ? ` · Rs. ${Number(form.price).toLocaleString("en-LK", { minimumFractionDigits: 2 })}` : ""}</small></div>
                {notice && <p className={`${styles.notice} ${errors && Object.keys(errors).length || retryAvailable ? styles.noticeError : ""}`} role={errors && Object.keys(errors).length || retryAvailable ? "alert" : "status"} aria-live={errors && Object.keys(errors).length || retryAvailable ? "assertive" : "polite"}>{notice}</p>}
                {retryAvailable && <button type="button" className={styles.retry} onClick={() => submit({ preventDefault() {} })}>Try again</button>}
                {successAdId && <p className={styles.successActions}><Link href={`/marketplace/${successAdId}`}>View listing</Link><Link href="/marketplace/my-ads">Manage my ads</Link></p>}
                <button className={styles.publish} type="submit" disabled={submitting}>{submitting ? "Submitting…" : editId ? "Edit & resubmit" : "Submit ad"} {!submitting && <span>→</span>}</button>
              </div>
            </aside>
          </div>
        </form>}
          </div>
    </main>
  );
}
