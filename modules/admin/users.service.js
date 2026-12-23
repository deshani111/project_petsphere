import { prisma } from "../../lib/prisma";
import bcrypt from "bcrypt";
import { randomBytes } from "node:crypto";
import { unlink } from "node:fs/promises";
import path from "node:path";
import { deleteOwnerVerificationDocument } from "../owner/identity-verification-storage.ts";
import { deleteSitterVerificationFiles } from "../sitter/verification-documents.js";
import { deleteProfileImages } from "../sitter/profile/profile-image.js";

const ROLES = new Set(["pet_owner", "pet_sitter"]);
const STATUSES = new Set(["active", "pending", "suspended"]);
const SORTS = { joined: { created_at: "desc" }, name: { first_name: "asc" } };
const select = { user_id: true, first_name: true, last_name: true, full_name: true, email: true, phone_number: true, role: true, is_verified: true, account_status: true, created_at: true, updated_at: true };

export function parseAdminUserId(value) { try { const id = BigInt(value); return id > 0n ? id : null; } catch { return null; } }
function statusOf(user) { return user.account_status === "suspended" ? "suspended" : user.is_verified ? "active" : "pending"; }
function mapUser(user) { return { id: `USR-${user.user_id}`, userId: String(user.user_id), name: `${user.first_name} ${user.last_name}`.trim() || user.full_name || "Unknown user", email: user.email, phoneNumber: user.phone_number || "", role: user.role === "pet_sitter" ? "sitter" : "pet_owner", joined: user.created_at.toISOString(), status: statusOf(user), isVerified: user.is_verified }; }

export async function listAdminUsers({ page = 1, pageSize = 8, search = "", role = "all", status = "all", sort = "joined" } = {}) {
  page = Math.max(1, Number(page) || 1); pageSize = Math.min(100, Math.max(1, Number(pageSize) || 8));
  const where = { role: { in: [...ROLES] }, account_status: { not: "deleted" } };
  if (role !== "all" && ROLES.has(role === "sitter" ? "pet_sitter" : role)) where.role = role === "sitter" ? "pet_sitter" : role;
  if (status === "suspended") where.account_status = "suspended";
  if (status === "active") { where.account_status = "active"; where.is_verified = true; }
  if (status === "pending") { where.account_status = "active"; where.is_verified = false; }
  const value = String(search).trim(); if (value) where.OR = [{ first_name: { contains: value, mode: "insensitive" } }, { last_name: { contains: value, mode: "insensitive" } }, { full_name: { contains: value, mode: "insensitive" } }, { email: { contains: value, mode: "insensitive" } }];
  const [total, rows, groups] = await Promise.all([
    prisma.users.count({ where }),
    prisma.users.findMany({ where, select, orderBy: SORTS[sort] || SORTS.joined, skip: (page - 1) * pageSize, take: pageSize }),
    prisma.users.groupBy({
      by: ["account_status", "is_verified"],
      where: { role: { in: [...ROLES] }, account_status: { not: "deleted" } },
      _count: { _all: true },
    }),
  ]);
  const summary = groups.reduce((counts, group) => {
    const count = group._count._all;
    counts.total += count;
    if (group.account_status === "suspended") counts.suspended += count;
    else if (group.is_verified) counts.active += count;
    else counts.pending += count;
    return counts;
  }, { total: 0, active: 0, pending: 0, suspended: 0 });
  return { users: rows.map(mapUser), total, page, pageSize, pageCount: Math.max(1, Math.ceil(total / pageSize)), summary };
}
export async function getAdminUser(id) { const user = await prisma.users.findFirst({ where: { user_id: id, role: { in: [...ROLES] }, account_status: { not: "deleted" } }, select }); return user ? mapUser(user) : null; }
export async function updateAdminUser(id, input) {
  if (!await getAdminUser(id)) return null; const data = {};
  if (input.name !== undefined) { const parts = String(input.name).trim().replace(/\s+/g, " ").split(" "); if (!parts[0] || String(input.name).trim().length > 200) throw new Error("A valid name is required."); data.first_name = parts.shift(); data.last_name = parts.join(" ") || data.first_name; }
  if (input.phoneNumber !== undefined) { const phone = String(input.phoneNumber).trim(); if (phone && !/^[+0-9()\-\s]{8,20}$/.test(phone)) throw new Error("Please provide a valid phone number."); data.phone_number = phone || null; }
  if (input.status !== undefined) { if (!STATUSES.has(input.status)) throw new Error("Invalid account status."); data.account_status = input.status === "suspended" ? "suspended" : "active"; }
  if (!Object.keys(data).length) throw new Error("No supported changes were supplied."); const user = await prisma.users.update({ where: { user_id: id }, data: { ...data, updated_at: new Date() }, select }); return mapUser(user);
}
export async function deleteAdminUser(id) {
  const user = await prisma.users.findFirst({
    where: { user_id: id, role: { in: [...ROLES] }, account_status: { not: "deleted" } },
    select: {
      user_id: true,
      pet_owner: { select: { owner_id: true, identity_verification: { select: { verification_id: true, documents: { select: { document_type: true, storage_path: true } } } } } },
      pet_sitter: { select: { sitter_id: true, profile_image: true } },
    },
  });
  if (!user) return false;
  const deletedEmail = `deleted-${user.user_id}@deleted.invalid`;
  const deletedPassword = randomBytes(48).toString("hex");
  const cleanupTasks = [];
  await prisma.$transaction(async (tx) => {
    await tx.emailVerificationToken.deleteMany({ where: { userId: id } });
    await tx.passwordResetToken.deleteMany({ where: { userId: id } });
    await tx.passwordResetRequest.deleteMany({ where: { userId: id } });
    await tx.blog_post.deleteMany({ where: { author_user_id: id } });
    if (user.pet_owner) {
      const ownerId = user.pet_owner.owner_id;
      const verificationId = user.pet_owner.identity_verification?.verification_id;
      for (const document of user.pet_owner.identity_verification?.documents ?? []) {
        cleanupTasks.push(() => deleteOwnerVerificationDocument(document.storage_path, ownerId, document.document_type));
      }
      if (verificationId) await tx.owner_identity_verification_document.deleteMany({ where: { verification_id: verificationId } });
      await tx.owner_identity_verification.updateMany({ where: { owner_id: ownerId }, data: { status: "not_submitted", rejection_reason: null, submitted_at: null, reviewed_at: null } });
      await tx.pet_owner.update({ where: { owner_id: ownerId }, data: { emergency_contact: null, address: null, city: null, bio: null } });
      const petRecords = await tx.pet.findMany({ where: { owner_id: ownerId }, select: { medical_report: true } });
      for (const pet of petRecords) cleanupTasks.push(() => deleteOwnerPetRecord(ownerId, pet.medical_report));
      await tx.pet.updateMany({ where: { owner_id: ownerId }, data: { pet_name: "Deleted pet", species: null, breed: null, gender: null, age: null, weight_kg: null, photo: null, medical_report: null, medical_notes: null } });
      await tx.booking_draft.deleteMany({ where: { owner_id: ownerId } });
      const ads = await tx.advertisement.findMany({ where: { owner_id: ownerId }, select: { ad_id: true, photo_url: true, photos: { select: { photo_url: true } } } });
      if (ads.length) {
        for (const photoUrl of ads.flatMap((ad) => [ad.photo_url, ...ad.photos.map((photo) => photo.photo_url)]).filter(Boolean)) cleanupTasks.push(() => deleteMarketplacePhoto(photoUrl));
        await tx.advertisement_photo.deleteMany({ where: { ad_id: { in: ads.map((row) => row.ad_id) } } });
        await tx.advertisement.updateMany({ where: { ad_id: { in: ads.map((row) => row.ad_id) } }, data: { status: "rejected", rejection_reason: "Account closed", description: null, photo_url: null, pet_name: null, breed: null, age: null, gender: null } });
      }
      await tx.booking.updateMany({ where: { owner_id: ownerId }, data: { notes: null } });
    }
    if (user.pet_sitter) {
      const sitterId = user.pet_sitter.sitter_id;
      if (user.pet_sitter.profile_image) cleanupTasks.push(() => deleteSitterProfileImage(sitterId, user.pet_sitter.profile_image));
      cleanupTasks.push(() => deleteSitterVerificationFiles(sitterId));
      await tx.sitter_bank_account.deleteMany({ where: { sitter_id: sitterId } });
      await tx.sitter_verification_document.deleteMany({ where: { sitter_id: sitterId } });
      await tx.sitter_availability.deleteMany({ where: { sitter_id: sitterId } });
      await tx.sitter_unavailable_date.deleteMany({ where: { sitter_id: sitterId } });
      await tx.pet_sitter.update({ where: { sitter_id: sitterId }, data: { address: null, bio: null, service_area: null, pet_preferences: null, profile_image: null, professional_title: null, experience_years: 0, is_available: false, is_verified: false } });
      await tx.pet_sitter_service.updateMany({ where: { sitter_id: sitterId }, data: { is_active: false } });
      const ads = await tx.advertisement.findMany({ where: { sitter_id: sitterId }, select: { ad_id: true, photo_url: true, photos: { select: { photo_url: true } } } });
      if (ads.length) {
        for (const photoUrl of ads.flatMap((ad) => [ad.photo_url, ...ad.photos.map((photo) => photo.photo_url)]).filter(Boolean)) cleanupTasks.push(() => deleteMarketplacePhoto(photoUrl));
        await tx.advertisement_photo.deleteMany({ where: { ad_id: { in: ads.map((row) => row.ad_id) } } });
        await tx.advertisement.updateMany({ where: { ad_id: { in: ads.map((row) => row.ad_id) } }, data: { status: "rejected", rejection_reason: "Account closed", description: null, photo_url: null, pet_name: null, breed: null, age: null, gender: null } });
      }
      await tx.booking.updateMany({ where: { sitter_id: sitterId }, data: { notes: null } });
    }
    await tx.message.updateMany({ where: { OR: [{ sender_id: id }, { receiver_id: id }] }, data: { message_text: "Message content removed after account deletion.", is_read: true } });
    await tx.notification.deleteMany({ where: { user_id: id } });
    await tx.users.update({
      where: { user_id: id },
      data: {
        first_name: "Deleted",
        last_name: "User",
        email: deletedEmail,
        password_hash: deletedPassword,
        phone_number: null,
        is_verified: false,
        emailVerified: false,
        account_status: "deleted",
        session_version: { increment: 1 },
        updated_at: new Date(),
      },
    });
  });
  const cleanup = await Promise.allSettled(cleanupTasks.map((remove) => remove()));
  for (const result of cleanup) if (result.status === "rejected") console.error("Account deletion file cleanup failed.", result.reason);
  return true;
}

async function deleteOwnerPetRecord(ownerId, url) {
  if (typeof url !== "string") return;
  const match = new RegExp(`^/api/pets/medical-record/${ownerId}-[0-9a-f-]+\\.(?:jpg|jpeg|png|webp|gif|bmp|pdf)$`, "i").exec(url);
  if (!match) return;
  await unlink(path.join(process.cwd(), "storage", "pet-records", path.basename(url))).catch((error) => { if (error.code !== "ENOENT") throw error; });
}

async function deleteMarketplacePhoto(url) {
  if (typeof url !== "string" || !url.startsWith("/uploads/marketplace/")) return;
  const filename = url.slice("/uploads/marketplace/".length);
  if (!/^[a-z0-9._-]+$/i.test(filename)) return;
  await unlink(path.join(process.cwd(), "public", "uploads", "marketplace", filename)).catch((error) => { if (error.code !== "ENOENT") throw error; });
}

async function deleteSitterProfileImage(sitterId, url) {
  if (typeof url !== "string" || !url.startsWith(`/uploads/sitters/sitter_${sitterId}_profile.`)) return;
  await deleteProfileImages(sitterId);
}
export async function createAdminUser(input) {
  const name = String(input.name || "").trim().replace(/\s+/g, " "); const email = String(input.email || "").trim().toLowerCase(); const phone = String(input.phoneNumber || "").trim(); const address = String(input.address || "").trim(); const password = String(input.password || ""); const role = input.role === "sitter" ? "pet_sitter" : input.role;
  if (!name || name.length > 200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !ROLES.has(role) || password.length < 8 || !address) throw new Error("Please provide a name, valid email, role, address, and password of at least 8 characters.");
  if (phone && !/^[+0-9()\-\s]{8,20}$/.test(phone)) throw new Error("Please provide a valid phone number.");
  const parts = name.split(" "); const firstName = parts.shift(); const lastName = parts.join(" ") || firstName; const password_hash = await bcrypt.hash(password, 12);
  const created = await prisma.$transaction(async (tx) => { const user = await tx.users.create({ data: { first_name: firstName, last_name: lastName, email, phone_number: phone || null, password_hash, role, is_verified: false, emailVerified: false }, select }); if (role === "pet_owner") await tx.pet_owner.create({ data: { user_id: user.user_id, address } }); else await tx.pet_sitter.create({ data: { user_id: user.user_id, address } }); return user; });
  return mapUser(created);
}
