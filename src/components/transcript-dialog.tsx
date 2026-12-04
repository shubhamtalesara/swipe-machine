"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api } from "@/lib/client/api";
import type { CreativeDetailDTO } from "@/lib/db/types";
import { TranscriptView } from "./transcript-view";
import { Dialog, Spinner } from "./ui";

export function TranscriptDialog({ postId, open, onOpenChange }: { postId: string; open: boolean; onOpenChange: (v: boolean) => void }) {
  const [detail, setDetail] = useState<CreativeDetailDTO | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || detail) return;
    let cancelled = false;
    api<CreativeDetailDTO>(`/api/creatives/${postId}`)
      .then((d) => !cancelled && setDetail(d))
      .catch((e) => !cancelled && setError(String(e.message ?? e)));
    return () => {
      cancelled = true;
    };
  }, [open, postId, detail]);

  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={detail?.creator ? `Transcript · @${detail.creator.handle}` : "Transcript"}
      description="Original spoken words, verbatim — not AI-edited."
      className="w-[min(94vw,680px)]"
    >
      {error ? (
        <p className="text-[13px] text-bad">{error}</p>
      ) : !detail ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : (
        <>
          <TranscriptView postId={postId} transcripts={detail.transcripts} onUpdated={(t) => setDetail({ ...detail, transcripts: t })} dense />
          <div className="mt-4 border-t border-line pt-3 text-right">
            <Link href={`/creative/${postId}`} className="text-[12.5px] text-fg-2 hover:text-accent">
              Open full breakdown →
            </Link>
          </div>
        </>
      )}
    </Dialog>
  );
}
