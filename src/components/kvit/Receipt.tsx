"use client";

import { useEffect, useRef, useState } from "react";
import Modal from "@/components/ui/Modal";
import Button from "@/components/ui/Button";
import { IconCamera, IconFile, IconImage, IconReceipt, IconTrash } from "@/components/ui/icons";
import { isPdf, removeCostReceipt, uploadCostReceipt } from "@/lib/kvit/car-photo";
import clsx from "@/lib/utils/clsx";

// Računi stroškov gospodinjstva (0026): izbira vira, predogled, ogled.

const SOURCES = [
  { id: "camera", label: "Kamera", Icon: IconCamera, accept: "image/*", capture: true },
  { id: "gallery", label: "Galerija", Icon: IconImage, accept: "image/*", capture: false },
  { id: "files", label: "Datoteke", Icon: IconFile, accept: "image/*,application/pdf", capture: false },
] as const;

// Trije gumbi: Kamera / Galerija / Datoteke (vhodna polja ostanejo v DOM-u,
// zato izbira datoteke ne izgine, ko se izbira zapre).
export function SourceButtons({
  onPick,
  disabled,
  className,
  pdf = true,
}: {
  onPick: (file: File) => void;
  disabled?: boolean;
  className?: string;
  pdf?: boolean; // Datoteke sprejmejo tudi PDF (bucket kvit-stroski)
}) {
  const refs = useRef<Record<string, HTMLInputElement | null>>({});
  return (
    <div className={clsx("grid grid-cols-3 gap-1.5", className)}>
      {SOURCES.map(({ id, label, Icon, accept, capture }) => (
        <button
          key={id}
          type="button"
          disabled={disabled}
          onClick={() => refs.current[id]?.click()}
          className="flex flex-col items-center gap-1 rounded-lg border border-gray-200 px-2 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          <Icon className="size-5" />
          {label}
          <input
            ref={(el) => {
              refs.current[id] = el;
            }}
            type="file"
            accept={pdf ? accept : "image/*"}
            {...(capture && { capture: "environment" as const })}
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) onPick(file);
            }}
          />
        </button>
      ))}
    </div>
  );
}

// Gumb „Dodaj račun“, ki odpre izbiro vira.
export function ReceiptButton({
  onPick,
  uploading,
  label = "Dodaj račun",
  pdf,
}: {
  onPick: (file: File) => void;
  uploading: boolean;
  label?: string;
  pdf?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="space-y-2">
      <button
        type="button"
        disabled={uploading}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={clsx(
          "flex w-full items-center justify-center gap-2 rounded-lg border border-dashed border-gray-300 px-3 py-3 text-sm font-medium text-gray-600 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800",
          uploading && "opacity-60"
        )}
      >
        <IconCamera className="size-5" />
        {uploading ? "Nalagam …" : label}
      </button>
      {open && (
        <SourceButtons
          disabled={uploading}
          pdf={pdf}
          onPick={(f) => {
            setOpen(false);
            onPick(f);
          }}
        />
      )}
    </div>
  );
}

// Sličica računa: slika ali oznaka PDF.
export function ReceiptThumb({
  path,
  url,
  onClick,
  className,
}: {
  path: string;
  url: string | null;
  onClick: () => void;
  className?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Odpri račun"
      className={clsx(
        "flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-gray-200 bg-gray-50 text-gray-500 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-400",
        className ?? "size-9"
      )}
    >
      {isPdf(path) ? (
        <span className="flex flex-col items-center text-[9px] font-semibold">
          <IconFile className="size-4" />
          PDF
        </span>
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element -- začasna povezava iz zasebnega bucketa
        <img src={url} alt="Račun" className="size-full object-cover" />
      ) : (
        <IconReceipt className="size-4" />
      )}
    </button>
  );
}

// Ogled računa: slika v oknu, PDF v novem zavihku; po želji gumb Izbriši.
export function ReceiptViewer({
  receipt,
  onClose,
  onDelete,
}: {
  receipt: { path: string; url: string | null } | null;
  onClose: () => void;
  onDelete?: () => void;
}) {
  const [confirm, setConfirm] = useState(false);
  return (
    <Modal open={receipt !== null} onClose={onClose} title="Račun">
      {receipt && (
        <div className="space-y-3">
          {isPdf(receipt.path) ? (
            <a
              href={receipt.url ?? "#"}
              target="_blank"
              rel="noreferrer"
              className="flex items-center justify-center gap-2 rounded-lg border border-gray-200 px-3 py-6 text-sm font-medium text-rose-600 hover:bg-gray-50 dark:border-gray-700 dark:text-rose-400 dark:hover:bg-gray-800"
            >
              <IconFile className="size-5" /> Odpri PDF
            </a>
          ) : receipt.url ? (
            <a href={receipt.url} target="_blank" rel="noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element -- začasna povezava iz zasebnega bucketa */}
              <img src={receipt.url} alt="Račun" className="max-h-[70vh] w-full rounded-md object-contain" />
            </a>
          ) : null}
          {onDelete && (
            <div className="flex justify-end">
              {confirm ? (
                <Button type="button" variant="danger" onClick={onDelete}>
                  Res izbriši račun
                </Button>
              ) : (
                <Button type="button" variant="ghost" onClick={() => setConfirm(true)}>
                  <IconTrash className="size-4" /> Izbriši račun
                </Button>
              )}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

// Račun v obrazcu (Ostalo, polnitev olja): naloži se takoj ob izbiri, obrazec
// shrani samo pot. Zaprt brez shranjevanja → naložene datoteke se pobrišejo.
export function useReceiptUpload(initialPath: string | null, initialUrl: string | null) {
  const [path, setPath] = useState<string | null>(initialPath);
  const [preview, setPreview] = useState<string | null>(initialPath ? initialUrl : null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fresh = useRef<string[]>([]);
  const saved = useRef(false);
  useEffect(() => {
    const list = fresh.current;
    return () => {
      if (!saved.current) list.forEach((p) => void removeCostReceipt(p));
    };
  }, []);

  const pick = async (file: File) => {
    setError(null);
    setUploading(true);
    try {
      const p = await uploadCostReceipt(file);
      fresh.current.push(p);
      setPath(p);
      setPreview(URL.createObjectURL(file));
    } catch {
      setError("Računa ni bilo mogoče naložiti.");
    } finally {
      setUploading(false);
    }
  };
  // Po uspešnem shranjevanju: zamenjane naložene datoteke niso več potrebne.
  const commit = () => {
    saved.current = true;
    fresh.current.filter((p) => p !== path).forEach((p) => void removeCostReceipt(p));
  };
  const clear = () => {
    setPath(null);
    setPreview(null);
  };
  return { path, preview, uploading, error, pick, commit, clear };
}

export function ReceiptField({ receipt }: { receipt: ReturnType<typeof useReceiptUpload> }) {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <p className="mb-1 text-sm font-medium text-gray-700 dark:text-gray-300">Račun</p>
      {receipt.path ? (
        <div className="flex items-center gap-3">
          <ReceiptThumb
            path={receipt.path}
            url={receipt.preview}
            onClick={() => receipt.preview && window.open(receipt.preview, "_blank")}
            className="h-24 w-20"
          />
          <div className="flex flex-col items-start gap-1.5">
            <button
              type="button"
              onClick={() => setOpen((v) => !v)}
              className="text-sm text-rose-600 hover:underline dark:text-rose-400"
            >
              {receipt.uploading ? "Nalagam …" : "Zamenjaj"}
            </button>
            <button
              type="button"
              onClick={receipt.clear}
              className="flex items-center gap-1 text-sm text-gray-500 hover:text-red-600 dark:text-gray-400"
            >
              <IconTrash className="h-3.5 w-3.5" /> Odstrani
            </button>
          </div>
        </div>
      ) : (
        <ReceiptButton onPick={receipt.pick} uploading={receipt.uploading} label="Slikaj ali dodaj račun" />
      )}
      {open && receipt.path && (
        <SourceButtons
          className="mt-2"
          disabled={receipt.uploading}
          onPick={(f) => {
            setOpen(false);
            void receipt.pick(f);
          }}
        />
      )}
      {receipt.error && <p className="mt-1 text-sm text-red-600 dark:text-red-400">{receipt.error}</p>}
    </div>
  );
}
