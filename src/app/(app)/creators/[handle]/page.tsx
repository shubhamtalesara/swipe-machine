import { Suspense } from "react";
import { CreatorProfile } from "@/components/creator-profile";

export default function CreatorPage({ params }: PageProps<"/creators/[handle]">) {
  return (
    <Suspense>
      <CreatorProfile params={params} />
    </Suspense>
  );
}
