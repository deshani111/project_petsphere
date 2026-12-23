"use client";

import Image from "next/image";
import { BookingNotifications } from "../bookings/booking-notifications";
import { useOwnerHeaderName } from "./owner-header-context";

type DashboardHeaderProps = {
  userName?: string;
  userImage?: string | null;
};

export function DashboardHeaderActions({ userName, userImage }: DashboardHeaderProps) {
  const ownerName = useOwnerHeaderName();
  const displayName = userName?.trim() || ownerName || "Pet Owner";
  const initials = displayName.split(/\s+/).filter(Boolean).slice(0, 2)
    .map((part) => part[0]?.toUpperCase()).join("") || "PO";

  return (
    <div className="flex shrink-0 items-center gap-2.5 sm:gap-4">
      <BookingNotifications role="owner" />
      <span className="hidden h-8 w-px bg-[#EEDFE1] sm:block" />
      <div className="flex items-center gap-2">
        <span className="relative grid size-10 place-items-center overflow-hidden rounded-full bg-[#A13D3F] text-[11px] font-bold text-white ring-4 ring-[#FFF1F2]">
          {userImage ? <Image src={userImage} alt="" fill unoptimized sizes="40px" className="object-cover" /> : initials}
        </span>
        <div className="hidden sm:block">
          <p className="max-w-40 truncate text-xs font-semibold leading-tight text-[#403537]">{displayName}</p>
          <p className="mt-0.5 text-[10px] leading-tight text-[#6F5D60]">Pet Owner</p>
        </div>
      </div>
    </div>
  );
}

export function DashboardHeader(props: DashboardHeaderProps) {
  return (
    <header className="sticky top-0 z-20 hidden min-h-16 justify-end border-b border-[#EEDFE1] bg-white/95 px-4 backdrop-blur sm:px-6 lg:flex lg:px-8">
      <DashboardHeaderActions {...props} />
    </header>
  );
}
