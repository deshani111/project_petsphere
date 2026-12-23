"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Plus, Trash2 } from "lucide-react";
import type { ApiPet } from "../lib/pet-api";
import PetCard from "./pet-card";
import styles from "./owner-dashboard/pet-family.module.css";

export default function PetsGrid({
  pets,
  onDelete,
}: {
  pets: ApiPet[];
  onDelete: (petId: string) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [deleteTarget, setDeleteTarget] = useState<ApiPet | null>(null);
  const [deleteError, setDeleteError] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);

  async function confirmDelete() {
    if (!deleteTarget || isDeleting) return;
    setIsDeleting(true);
    setDeleteError("");
    try {
      await onDelete(deleteTarget.pet_id);
      dialog.current?.close();
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : "Could not delete pet. Please try again.");
    } finally {
      setIsDeleting(false);
    }
  }

  return (
    <>
      <section className={styles.grid} aria-label="Pet profiles">
        {pets.map((pet) => (
          <PetCard key={pet.pet_id} pet={pet} onDelete={() => {
            setDeleteError("");
            setDeleteTarget(pet);
            dialog.current?.showModal();
          }} />
        ))}
        <Link href="/owner/pets/add" className={styles.add}>
          <span><Plus size={24} /></span>
          Add another pet
        </Link>
      </section>

      <dialog ref={dialog} className={styles.dialog} aria-labelledby="delete-pet-title"
        onCancel={(event) => { if (isDeleting) event.preventDefault(); }}
        onClose={() => setDeleteTarget(null)}>
        <span className={styles.rose}><Trash2 size={21} /></span>
        <h2 id="delete-pet-title">Delete pet?</h2>
        <p>Are you sure you want to delete <strong>{deleteTarget?.pet_name}</strong>?</p>
        {deleteError && <p role="alert">{deleteError}</p>}
        <div>
          <button type="button" disabled={isDeleting} onClick={() => dialog.current?.close()}>
            Cancel
          </button>
          <button type="button" disabled={isDeleting} className={styles.primary} onClick={confirmDelete}>
            {isDeleting ? "Deleting…" : "Delete"}
          </button>
        </div>
      </dialog>
    </>
  );
}
