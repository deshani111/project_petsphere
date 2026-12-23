"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight, ArrowDownWideNarrow, CalendarDays, ChevronDown,
  PawPrint, Plus, Search, Shapes,
} from "lucide-react";
import styles from "./pet-family.module.css";

import PetsGrid from "../pets-grid";
import { SkeletonCard } from "../shared/skeleton";
import { type ApiPet, getApiMessage } from "../../lib/pet-api";

type PetCategory = "all" | "dogs" | "cats" | "birds" | "other";

const categoryMatches: Record<
  Exclude<PetCategory, "all" | "other">,
  RegExp
> = {
  dogs: /dog|canine/i,
  cats: /cat|feline/i,
  birds: /bird|avian/i,
};

function getCategory(
  pet: ApiPet
): Exclude<PetCategory, "all"> {
  const species = pet.species?.trim() ?? "";

  if (!species) return "other";

  for (const category of ["dogs", "cats", "birds"] as const) {
    if (categoryMatches[category].test(species)) {
      return category;
    }
  }

  return "other";
}

function formatBookingDate(value: string | null) {
  if (!value) return "Nothing scheduled";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "Nothing scheduled";
  }

  return `Next: ${new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Colombo",
    weekday: "short",
    month: "short",
    day: "numeric",
  }).format(date)}`;
}

export function PetFamilyPage({
  upcomingBookingCount,
  nextBookingDate,
}: {
  upcomingBookingCount: number;
  nextBookingDate: string | null;
}) {
  const [pets, setPets] = useState<ApiPet[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [category, setCategory] = useState<PetCategory>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"recent" | "name">("recent");

  const loadPets = useCallback(async () => {
    try {
      const response = await fetch("/api/pets", {
        cache: "no-store",
      });

      if (!response.ok) {
        throw new Error(await getApiMessage(response));
      }

      setPets(await response.json());
      setError("");
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : "Could not load pets. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      void loadPets();
    }, 0);

    return () => window.clearTimeout(timeout);
  }, [loadPets]);

  const species = useMemo(
    () =>
      Array.from(
        new Set(
          pets
            .map((pet) => pet.species?.trim())
            .filter((value): value is string => Boolean(value))
        )
      ).sort((a, b) => a.localeCompare(b)),
    [pets]
  );

  const categoryCounts = useMemo(
    () => ({
      all: pets.length,
      dogs: pets.filter((pet) => getCategory(pet) === "dogs").length,
      cats: pets.filter((pet) => getCategory(pet) === "cats").length,
      birds: pets.filter((pet) => getCategory(pet) === "birds").length,
      other: pets.filter((pet) => getCategory(pet) === "other").length,
    }),
    [pets]
  );

  const visiblePets = useMemo(
    () =>
      pets
        .filter(
          (pet) =>
            category === "all" || getCategory(pet) === category
        )
        .filter((pet) =>
          `${pet.pet_name} ${pet.species ?? ""} ${pet.breed ?? ""}`
            .toLowerCase()
            .includes(search.trim().toLowerCase())
        )
        .sort((a, b) =>
          sort === "name"
            ? a.pet_name.localeCompare(b.pet_name)
            : new Date(b.created_date).getTime() -
              new Date(a.created_date).getTime()
        ),
    [pets, category, search, sort]
  );

  const resetFilters = () => {
    setCategory("all");
    setSearch("");
  };

  const categoryOptions: Array<{
    key: PetCategory;
    label: string;
    count: number;
  }> = [
    { key: "all", label: "All", count: categoryCounts.all },
    { key: "dogs", label: "Dogs", count: categoryCounts.dogs },
    { key: "cats", label: "Cats", count: categoryCounts.cats },
    { key: "birds", label: "Birds", count: categoryCounts.birds },
    ...(categoryCounts.other > 0 || category === "other"
      ? [
          {
            key: "other" as const,
            label: "Other",
            count: categoryCounts.other,
          },
        ]
      : []),
  ];

  const handleDelete = async (petId: string) => {
    const response = await fetch(
      `/api/pets/${encodeURIComponent(petId)}`,
      { method: "DELETE" }
    );

    if (!response.ok) {
      throw new Error(await getApiMessage(response));
    }

    await loadPets();
  };

  const ready = !isLoading && !error;

  return (
    <main className={styles.page}>
      <div className={styles.content}>
        <header className={styles.heading}>
          <div>
            <h1>My pets</h1>
            <p>Manage your pets’ profiles and care details.</p>
          </div>
          <Link className={styles.primary} href="/owner/pets/add">
            <Plus size={19} /> Add a pet
          </Link>
        </header>

        <section className={styles.summary} aria-label="Pet family summary">
          <div>
            <span className={styles.rose}><PawPrint /></span>
            <div>Total pets<strong>{ready ? pets.length : "—"}</strong></div>
          </div>
          <div>
            <span className={styles.mint}><Shapes /></span>
            <div>Species
              <div className={styles.next}>
                <strong>{ready ? species.length : "—"}</strong>
                {ready && species.length > 0 && <small>{species.join(" · ")}</small>}
              </div>
            </div>
          </div>
          <Link href="/owner/bookings">
            <span className={styles.lilac}><CalendarDays /></span>
            <div>Upcoming bookings
              <div className={styles.next}>
                <strong>{upcomingBookingCount}</strong>
                <small>{formatBookingDate(nextBookingDate)}</small>
              </div>
            </div>
            <ArrowUpRight size={18} />
          </Link>
        </section>

        {ready && pets.length > 0 && (
          <div className={styles.toolbar}>
            <div className={styles.filters} role="group" aria-label="Filter pets by species">
              {categoryOptions.map(({ key, label, count }) => (
                <button key={key} type="button" onClick={() => setCategory(key)}
                  aria-pressed={category === key}>
                  {label}<span>{count}</span>
                </button>
              ))}
            </div>
            <div className={styles.tools}>
              <label>
                <Search size={17} />
                <input type="search" value={search} onChange={(event) => setSearch(event.target.value)}
                  placeholder="Search pets" aria-label="Search pets by name, species or breed" />
              </label>
              <label>
                <ArrowDownWideNarrow size={17} />
                <select value={sort} aria-label="Sort pets"
                  onChange={(event) => setSort(event.target.value as "recent" | "name")}>
                  <option value="recent">Newest first</option>
                  <option value="name">Name A–Z</option>
                </select>
                <ChevronDown size={15} />
              </label>
            </div>
          </div>
        )}

        {error ? (
          <div role="alert" className={styles.empty}>
            <h2>Couldn’t load your pets</h2>
            <p>{error}</p>
            <button type="button" className={styles.primary} onClick={() => {
              setIsLoading(true);
              setError("");
              void loadPets();
            }}>Try again</button>
          </div>
        ) : isLoading ? (
          <div className={styles.grid} role="status" aria-label="Loading pets">
            {[1, 2, 3].map((id) => <SkeletonCard key={id} />)}
          </div>
        ) : !pets.length ? (
          <section className={styles.empty}>
            <span className={styles.rose}><PawPrint /></span>
            <h2>Add your first pet</h2>
            <p>Create a profile to share your pet’s needs with a sitter.</p>
            <Link className={styles.primary} href="/owner/pets/add"><Plus size={18} /> Add a pet</Link>
          </section>
        ) : !visiblePets.length ? (
          <section className={styles.empty} role="status">
            <Search size={26} />
            <h2>No matching pets</h2>
            <p>Try a different name, breed or species.</p>
            <button className={styles.primary} type="button" onClick={resetFilters}>Clear filters</button>
          </section>
        ) : (
          <PetsGrid pets={visiblePets} onDelete={handleDelete} />
        )}
      </div>
    </main>
  );
}
