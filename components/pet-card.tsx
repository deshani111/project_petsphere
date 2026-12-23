"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Cake, PawPrint, Pencil, Trash2, Weight } from "lucide-react";
import type { ApiPet } from "../lib/pet-api";
import styles from "./owner-dashboard/pet-family.module.css";

export default function PetCard({ pet, onDelete }: { pet: ApiPet; onDelete: () => void }) {
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);
  const href = `/owner/pets/${pet.pet_id}`;
  const { pet_name: name, species, breed, age, gender, weight_kg: weight, photo } = pet;

  return (
    <article className={styles.card} aria-label={name}>
      <div className={styles.photo}>
        {photo && photo !== failedPhoto ? (
          <Image src={photo} alt="" fill unoptimized onError={() => setFailedPhoto(photo)} />
        ) : (
          <PawPrint size={59} strokeWidth={1.4} aria-label="No photo available" />
        )}
        <span><PawPrint size={14} />{species || "Pet"}</span>
      </div>
      <div className={styles.details}>
        <h2>{name}</h2>
        <p>{[breed, gender].filter(Boolean).join(" · ") || "Breed not listed"}</p>
        {(age != null || weight) && (
          <div className={styles.facts}>
            {age != null && <span><Cake size={16} />{age} {age === 1 ? "year" : "years"} old</span>}
            {weight && <span><Weight size={16} />{weight} kg</span>}
          </div>
        )}
      </div>
      <footer className={styles.actions}>
        <Link href={href} aria-label={`View profile for ${name}`}>View profile <ArrowRight size={16} /></Link>
        <Link href={`${href}/edit`} aria-label={`Edit ${name}`} title={`Edit ${name}`}><Pencil size={16} /></Link>
        <button type="button" onClick={onDelete} aria-label={`Delete ${name}`} title={`Delete ${name}`}>
          <Trash2 size={16} />
        </button>
      </footer>
    </article>
  );
}
