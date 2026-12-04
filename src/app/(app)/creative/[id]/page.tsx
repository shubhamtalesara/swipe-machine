import { Suspense } from "react";
import { CreativeDetail } from "@/components/creative-detail";

export default function CreativePage({ params }: PageProps<"/creative/[id]">) {
  return (
    <Suspense>
      <CreativeDetail params={params} />
    </Suspense>
  );
}
