"use client";
import { basePath } from "@/lib/client/api";
import { useLanguage } from "@/lib/client/i18n";
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import Reader from "@/components/reader/Reader";
import Desk from "@/components/reader/Desk";
import { deskEnabled } from "@/lib/client/deskStore";
import Link from "next/link";

function OpenBook() {
  const { tr } = useLanguage();
  // The server edition also uses this shell for offline /read/[id] navigations.
  const path = typeof window === "undefined" ? "" : location.pathname;
  const params = useSearchParams();
  const id = params.get("id") ?? path.match(/\/read\/([^/]+)$/)?.[1];
  if (deskEnabled && params.get("desk") === "1") return <Desk requested={id ?? null} />;
  return id ? <Reader key={id} id={id} /> : <Link href="/">{tr("В библиотеку")}</Link>;
}

export default function ReadPage() {
  return <Suspense fallback={
    <div className="reader-loading fixed inset-0"
      style={{ "--room-image": 'url("' + basePath + '/cabinet.webp")' } as React.CSSProperties} />
  }><OpenBook /></Suspense>;
}
