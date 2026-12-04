import "server-only";
import { db } from "./client";
import type { CollectionDTO, DiscoveryQueryDTO } from "./types";

// ---- saved items (swipe file) ---------------------------------------------
export async function savePost(postId: string, patch: { notes?: string | null; tags?: string[] } = {}) {
  const sql = db();
  await sql`
    insert into saved_items (post_id, notes, tags) values (${postId}, ${patch.notes ?? null}, ${patch.tags ?? []})
    on conflict (post_id) do update set
      notes = ${patch.notes === undefined ? sql`saved_items.notes` : patch.notes},
      tags = ${patch.tags === undefined ? sql`saved_items.tags` : patch.tags},
      updated_at = now()`;
}

export async function unsavePost(postId: string) {
  const sql = db();
  await sql`delete from saved_items where post_id = ${postId}`;
  await sql`delete from collection_items where post_id = ${postId}`;
}

export async function allTags() {
  const rows = await db()<{ tag: string; n: number }[]>`
    select tag, count(*)::int as n from saved_items, unnest(tags) as tag group by tag order by n desc, tag`;
  return rows;
}

// ---- collections -----------------------------------------------------------
export async function listCollections(): Promise<CollectionDTO[]> {
  const rows = await db()<{ id: string; name: string; description: string | null; n: number }[]>`
    select c.id, c.name, c.description, count(ci.post_id)::int as n
    from collections c left join collection_items ci on ci.collection_id = c.id
    group by c.id order by c.sort_order, c.created_at`;
  return rows.map((r) => ({ id: r.id, name: r.name, description: r.description, itemCount: r.n }));
}

export async function createCollection(name: string, description?: string | null) {
  const [row] = await db()<{ id: string }[]>`
    insert into collections (name, description, sort_order)
    values (${name}, ${description ?? null}, (select coalesce(max(sort_order), 0) + 1 from collections))
    returning id`;
  return row.id;
}

export async function deleteCollection(id: string) {
  await db()`delete from collections where id = ${id}`;
}

export async function renameCollection(id: string, name: string, description?: string | null) {
  await db()`update collections set name = ${name}, description = ${description ?? null} where id = ${id}`;
}

export async function setPostCollections(postId: string, collectionIds: string[]) {
  const sql = db();
  await savePost(postId); // collecting implies saving
  await sql.begin(async (tx) => {
    await tx`delete from collection_items where post_id = ${postId}`;
    for (const cid of collectionIds) {
      await tx`insert into collection_items (collection_id, post_id) values (${cid}, ${postId}) on conflict do nothing`;
    }
  });
}

// ---- discovery queries -----------------------------------------------------
export async function listDiscoveryQueries(): Promise<DiscoveryQueryDTO[]> {
  const rows = await db()`select * from discovery_queries order by created_at`;
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    query: r.query,
    enabled: r.enabled,
    lastRunAt: r.last_run_at ? new Date(r.last_run_at).toISOString() : null,
    lastFound: r.last_found,
  }));
}

export async function upsertDiscoveryQuery(q: { id?: string; label: string; query: string; enabled?: boolean }) {
  const sql = db();
  if (q.id) {
    await sql`update discovery_queries set label = ${q.label}, query = ${q.query}, enabled = ${q.enabled ?? true} where id = ${q.id}`;
    return q.id;
  }
  const [row] = await sql<{ id: string }[]>`
    insert into discovery_queries (label, query, enabled) values (${q.label}, ${q.query}, ${q.enabled ?? true}) returning id`;
  return row.id;
}

export async function deleteDiscoveryQuery(id: string) {
  await db()`delete from discovery_queries where id = ${id}`;
}
