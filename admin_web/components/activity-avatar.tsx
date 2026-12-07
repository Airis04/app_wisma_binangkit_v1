"use client";

import { Avatar } from "radix-ui";
import { Bell } from "lucide-react";

export function ActivityAvatar({ name, image, system = false }: { name: string; image?: string | null; system?: boolean }) {
  const initials = name.trim().split(/\s+/).slice(0, 2).map(namePart => [...namePart][0]).join("").toLocaleUpperCase("id-ID");
  const profileImage = image && /^\/uploads\/profiles\/[\w-]+\.(?:webp|png|jpe?g)$/i.test(image) ? image : null;
  return <Avatar.Root aria-hidden className="inline-flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-blue-100 text-sm font-semibold text-blue-950">
    {profileImage && <Avatar.Image src={profileImage} alt="" className="size-full object-cover" />}
    <Avatar.Fallback className="grid size-full place-items-center">{system ? <Bell className="size-4" /> : initials}</Avatar.Fallback>
  </Avatar.Root>;
}
