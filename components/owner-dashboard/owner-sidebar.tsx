
"use client";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { ElementType } from "react";

import {
  CalendarIcon,
  FileIcon,
  GridIcon,
  LogOutIcon,
  MailIcon,
  PawIcon,
  SearchIcon,
  StoreIcon,
  StarIcon,
  UserIcon,
} from "./dashboard-icons";

const navigation = [
  {
    label: "Dashboard",
    icon: GridIcon,
    href: "/owner/dashboard",
    group: "Manage",
  },
  {
    label: "My Pets",
    icon: PawIcon,
    href: "/owner/pets",
    group: "Manage",
  },
  {
    label: "Find a Sitter",
    icon: SearchIcon,
    href: "/owner/sitters",
    group: "Manage",
  },
  {
    label: "My Bookings",
    icon: CalendarIcon,
    href: "/owner/bookings",
    group: "Manage",
  },
  {
    label: "Reviews",
    icon: StarIcon,
    href: "/owner/reviews",
    group: "Manage",
  },
  {
    label: "Messages",
    icon: MailIcon,
    href: "/owner/messages",
    group: "Manage",
  },
  {
    label: "Marketplace",
    icon: StoreIcon,
    href: "/marketplace",
    group: "Explore",
  },
  {
    label: "Blog",
    icon: FileIcon,
    href: "/blog",
    group: "Explore",
  },
  {
    label: "My Profile",
    icon: UserIcon,
    href: "/owner/profile",
    group: "Account",
  },
];

const groups = ["Manage", "Explore", "Account"];

type SidebarItem = {
  label: string;
  icon: ElementType<{ className?: string }>;
  href: string;
  group: string;
  badge?: number;
  activePrefixes?: string[];
};

type OwnerSidebarProps = {
  items?: SidebarItem[];
  homeHref?: string;
  navigationLabel?: string;
  navigationId?: string;
  navigationName?: string;
  scrollable?: boolean;
  mobileActions?: React.ReactNode;
  onLogout?: () => void;
};

export function OwnerSidebar({
  items = navigation,
  homeHref = "/owner/dashboard",
  navigationLabel = "Owner dashboard navigation",
  navigationId = "owner-sidebar-navigation",
  navigationName = "owner",
  scrollable = true,
  mobileActions,
  onLogout,
}: OwnerSidebarProps = {}) {
  const router = useRouter();
  async function handleLogout() {
    const response = await fetch("/api/auth/logout", { method: "POST" });
    if (!response.ok) return;
    router.replace("/login");
    router.refresh();
  }
  const pathname = usePathname() || "";

  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);

  // Close mobile navigation using Escape.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setMobileOpen(false);
      }
    }

    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  // Prevent background scrolling while the mobile drawer is open.
  useEffect(() => {
    if (!mobileOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [mobileOpen]);

  function isActive(label: string, href: string, activePrefixes?: string[]) {
    if (activePrefixes?.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))) {
      return true;
    }
    if (href === homeHref) {
      return pathname === href;
    }
    // The booking wizard is reached from Find a Sitter, so keep that item active
    // throughout the service, pet, dates, and instructions steps.
    if (label === "Find a Sitter" && pathname.startsWith("/owner/bookings/new")) {
      return true;
    }
    // Marketplace includes both public and owner marketplace pages.
    if (label === "Marketplace") {
      return (
        pathname === "/marketplace" ||
        pathname.startsWith("/marketplace/") ||
        pathname === "/owner/marketplace" ||
        pathname.startsWith("/owner/marketplace/")
      );
    }

    // Exclude the new booking wizard from My Bookings.
    if (href === "/owner/bookings") {
      return (
        pathname === "/owner/bookings" ||
        (pathname.startsWith("/owner/bookings/") &&
          !pathname.startsWith("/owner/bookings/new"))
      );
    }

    return (
      href.startsWith("/") &&
      (pathname === href || pathname.startsWith(`${href}/`))
    );
  }

  function closeMobileMenu() {
    setMobileOpen(false);
  }

  return (
    <>
      {/* Mobile Top Bar */}
      <div className="relative flex h-16 items-center justify-between border-b border-[#EEDFE1] bg-white px-3 lg:hidden">
        <button
          type="button"
          aria-label={mobileOpen ? `Close ${navigationName} navigation` : `Open ${navigationName} navigation`}
          aria-expanded={mobileOpen}
          aria-controls={navigationId}
          onClick={() => setMobileOpen((open) => !open)}
          className="relative z-10 grid size-11 shrink-0 place-items-center rounded-lg text-[#6F6E78] transition-colors duration-200 hover:bg-[#FFF1F2] hover:text-[#A13D3F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A13D3F]"
        >
          <span className="sr-only">{mobileOpen ? "Close menu" : "Open menu"}</span>
          <span className="relative block h-4 w-5" aria-hidden="true">
            <span className={`absolute left-0 top-0 h-0.5 w-5 bg-current transition ${mobileOpen ? "translate-y-2 rotate-45" : ""}`} />
            <span className={`absolute left-0 top-2 h-0.5 w-5 bg-current transition ${mobileOpen ? "opacity-0" : ""}`} />
            <span className={`absolute left-0 top-4 h-0.5 w-5 bg-current transition ${mobileOpen ? "-translate-y-2 -rotate-45" : ""}`} />
          </span>
        </button>

        <Link href={homeHref} aria-label="PetSphere dashboard" onClick={closeMobileMenu} className="absolute left-1/2 -translate-x-1/2">
          <Image src="/petsphere-logo.svg" alt="PetSphere" width={160} height={40} priority className="h-auto w-36" />
        </Link>

        <div className="relative z-10">{mobileActions}</div>
      </div>
      {/* Mobile Overlay */}
      {mobileOpen && (
        <button
          type="button"
          aria-label={`Close ${navigationName} navigation`}
          onClick={closeMobileMenu}
          className="fixed inset-0 z-40 bg-black/30 lg:hidden"
        />
      )}

      {/* Sidebar */}
      <div
        aria-hidden="true"
        className={`hidden shrink-0 lg:block ${
          collapsed ? "lg:w-18" : "lg:w-60"
        }`}
      />
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col ${scrollable ? "overflow-y-auto" : "overflow-y-hidden"} border-r border-[#EEDFE1] bg-white shadow-xl transition-[transform,width] duration-200 lg:fixed lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0 lg:shadow-none ${
          mobileOpen ? "translate-x-0" : "-translate-x-full"
        } ${
          collapsed ? "lg:w-18" : "lg:w-60"
        }`}
      >
        <div className={`flex flex-col px-3 ${scrollable ? "min-h-full py-5" : "h-full min-h-0 py-3"}`}>

          {/* Logo and Collapse Button */}
          <div
            className={`flex items-center ${
              collapsed ? "justify-center" : "justify-between"
            } px-2`}
          >
            <Link
              href={homeHref}
              aria-label="PetSphere dashboard"
              onClick={closeMobileMenu}
              className={`block overflow-hidden transition-[width] duration-200 ${
                collapsed ? "hidden" : "w-45"
              }`}
            >
              <Image
                src="/petsphere-logo.svg"
                alt="PetSphere"
                width={180}
                height={45}
                priority
                className="h-auto w-full"
              />
            </Link>

            <button
              type="button"
              aria-label={
                collapsed ? "Expand sidebar" : "Collapse sidebar"
              }
              aria-expanded={!collapsed}
              onClick={() => setCollapsed((value) => !value)}
              className="hidden size-9 shrink-0 place-items-center rounded-xl text-[#6F6E78] transition-colors duration-200 hover:bg-[#FFF1F2] hover:text-[#A13D3F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A13D3F] lg:grid"
            >
              <svg
                className="size-4"
                viewBox="0 0 20 20"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                aria-hidden="true"
              >
                <rect x="2.75" y="3" width="14.5" height="14" rx="2" />
                <path d="M7.5 3v14" />
                <path
                  d={collapsed ? "m11 7 3 3-3 3" : "m13 7-3 3 3 3"}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </button>
          </div>

          {/* Navigation Groups */}
          <nav
            id={navigationId}
            aria-label={navigationLabel}
            className={`flex flex-col ${scrollable ? "mt-7 gap-5" : "mt-5 min-h-0 flex-1 gap-2 overflow-hidden"}`}
          >
            {groups.map((group) => {
              const reviewEnabled = process.env.NEXT_PUBLIC_REVIEW_SYSTEM_ENABLED !== "false";
              const groupItems = items.filter(
                (item) => item.group === group
                  && (reviewEnabled || !item.href.includes("/reviews"))
              );

              if (groupItems.length === 0) return null;

              return (
                <div key={group} className={scrollable ? "shrink-0" : "flex min-h-0 flex-col"}>
                  {!collapsed && (
                    <p className={`${scrollable ? "mb-2 text-[11px]" : "mb-1 text-[10px]"} px-3 font-semibold uppercase tracking-[0.12em] text-[#75686A]`}>
                      {group}
                    </p>
                  )}

                  <div className={scrollable ? "space-y-0.5" : "flex min-h-0 flex-1 flex-col gap-0.5"}>
                    {groupItems.map(({ label, icon: Icon, href, badge, activePrefixes }) => {
                      const active = isActive(label, href, activePrefixes);

                      return (
                        <Link
                          key={label}
                          href={href}
                          aria-current={
                            active ? "page" : undefined
                          }
                          aria-label={
                            collapsed ? label : undefined
                          }
                          title={collapsed ? label : undefined}
                          onClick={closeMobileMenu}
                          className={`group relative flex min-h-11 items-center gap-2.5 rounded-xl px-2.5 text-sm font-medium tracking-[0.005em] transition-colors duration-200 focus-visible:outline focus-visible:outline-offset-2 focus-visible:outline-[#A13D3F] ${
                            collapsed ? "justify-center" : ""
                          } ${
                            active
                              ? "bg-[#A13D3F]! text-white! shadow-sm"
                              : "text-[#403537] hover:bg-[#FFF1F2] hover:text-[#A13D3F]"
                          }`}
                        >
                          <Icon
                            className={`size-[18px] shrink-0 transition-colors duration-200 ${
                              active
                                ? "text-white!"
                                : "text-[#75686A] group-hover:text-[#A13D3F]"
                            }`}
                          />

                          {!collapsed && (
                            <span>{label}</span>
                          )}

                          {!collapsed && badge !== undefined && badge > 0 && (
                            <span
                              aria-label={`${badge} pending ads`}
                              className={`ml-auto min-w-5 rounded-full px-1.5 py-0.5 text-center text-[10px] font-semibold leading-3 ${
                                active
                                  ? "bg-white text-[#A13D3F]"
                                  : "bg-[#A13D3F] text-white"
                              }`}
                            >
                              {badge}
                            </span>
                          )}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </nav>

          {/* Logout */}
          <div className="mt-auto shrink-0 border-t border-[#EEDFE1] pt-2">
            {onLogout ? (
              <button
                type="button"
                onClick={onLogout}
                aria-label={collapsed ? "Log out" : undefined}
                title={collapsed ? "Log out" : undefined}
                className={`group flex min-h-11 w-full items-center gap-2.5 rounded-xl border-0 bg-transparent px-2.5 text-left text-sm font-medium tracking-[0.005em] text-[#403537] transition-colors duration-200 hover:bg-[#FFF1F2] hover:text-[#A13D3F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A13D3F] ${
                  collapsed ? "justify-center" : ""
                }`}
              >
                <LogOutIcon className="size-[18px] shrink-0 text-[#75686A] transition-colors duration-200 group-hover:text-[#A13D3F]" />
                {!collapsed && "Logout"}
              </button>
            ) : (
              <form onSubmit={(event) => { event.preventDefault(); handleLogout(); }}>
                <button
                  type="submit"
                  aria-label={collapsed ? "Log out" : undefined}
                  title={collapsed ? "Log out" : undefined}
                  className={`group flex min-h-11 w-full items-center gap-2.5 rounded-xl border-0 bg-transparent px-2.5 text-left text-sm font-medium tracking-[0.005em] text-[#403537] transition-colors duration-200 hover:bg-[#FFF1F2] hover:text-[#A13D3F] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A13D3F] ${
                    collapsed ? "justify-center" : ""
                  }`}
                >
                  <LogOutIcon className="size-[18px] shrink-0 text-[#75686A] transition-colors duration-200 group-hover:text-[#A13D3F]" />
                  {!collapsed && "Logout"}
                </button>
              </form>
            )}
          </div>
        </div>
      </aside>
    </>
  );
}

