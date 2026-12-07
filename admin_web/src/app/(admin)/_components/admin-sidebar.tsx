"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  LayoutDashboard,
  CalendarDays,
  BedDouble,
  Wallet,
  CreditCard,
  Building2,
  Bell,
  MessageSquare,
  Settings,
  ChartNoAxesCombined,
  Menu,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

const menuItems = [
  { href: "/dasbor", label: "Dasbor", icon: LayoutDashboard },
  { href: "/pemesanan", label: "Pemesanan", icon: CalendarDays },
  { href: "/unit", label: "Unit", icon: BedDouble },
  { href: "/keuangan", label: "Keuangan", icon: Wallet },
  { href: "/pembayaran", label: "Pembayaran", icon: CreditCard },
  { href: "/aduan", label: "Aduan", icon: MessageSquare },
  { href: "/notifikasi", label: "Notifikasi", icon: Bell },
  { href: "/laporan", label: "Laporan", icon: ChartNoAxesCombined },
  { href: "/kebijakan", label: "Kebijakan", icon: Settings },
];

function AdminNavigation({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  return (
    <nav aria-label="Navigasi admin" className="min-h-0 flex-1 space-y-1 overflow-y-auto px-3 py-4 lg:px-4">
      {menuItems.map(({ href, label, icon: Icon }) => {
        const isActive = pathname === href || pathname.startsWith(`${href}/`);
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={isActive ? (pathname === href ? "page" : "location") : undefined}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white",
              isActive ? "bg-white text-[#1E3A8A]" : "text-white hover:bg-white/10",
            )}
          >
            <Icon size={20} aria-hidden />
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}

export default function AdminSidebar() {
  return (
    <aside className="hidden w-72 shrink-0 flex-col bg-[#1E3A8A] text-white lg:flex">
      <div className="border-b border-white/10 p-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-md bg-white/15">
            <Building2 size={24} className="text-white" />
          </div>
          <div>
            <p className="text-xl font-bold">Wisma Binangkit</p>
            <p className="text-xs font-medium text-white">Manajemen Admin</p>
          </div>
        </div>
      </div>

      <AdminNavigation />
    </aside>
  );
}

export function AdminMobileNavigation() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="icon" className="size-11 shrink-0 lg:hidden" aria-label="Buka menu admin">
          <Menu aria-hidden />
        </Button>
      </DialogTrigger>
      <DialogContent
        showCloseButton={false}
        className="left-0 top-0 flex h-dvh max-h-dvh w-[calc(100%-2rem)] max-w-80 translate-x-0 translate-y-0 flex-col gap-0 rounded-none bg-[#1E3A8A] p-0 text-white sm:max-w-80"
      >
        <div className="flex items-center justify-between gap-2 border-b border-white/20 p-3">
          <DialogTitle className="pl-3 text-base font-semibold">Menu admin</DialogTitle>
          <DialogClose asChild><Button variant="ghost" className="h-11 hover:bg-white/10 hover:text-white">Tutup</Button></DialogClose>
        </div>
        <DialogDescription className="sr-only">Navigasi Wisma Binangkit</DialogDescription>
        <AdminNavigation onNavigate={() => setOpen(false)} />
      </DialogContent>
    </Dialog>
  );
}
