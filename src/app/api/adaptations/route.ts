import { handler } from "@/lib/api";
import { listAdaptations } from "@/lib/adaptation/service";

export const GET = handler(async () => {
  const rows = await listAdaptations();
  return {
    adaptations: rows.map((r) => ({
      id: r.id,
      postId: r.post_id,
      title: r.title,
      text: r.edited_text ?? r.adapted_text ?? "",
      edited: Boolean(r.edited_text),
      handle: r.handle,
      thumbnailUrl: r.thumbnail_url,
      updatedAt: new Date(r.updated_at).toISOString(),
    })),
  };
});
