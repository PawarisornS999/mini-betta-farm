export type ProductActor = { id: string; isOwner: boolean };

export function canManageProduct(actor: ProductActor, createdByAdminId: string | null) {
  return actor.isOwner || createdByAdminId === actor.id;
}

export function productWriteFilter(id: string, actor: ProductActor) {
  const filter = `id=eq.${encodeURIComponent(id)}`;
  return actor.isOwner ? filter : `${filter}&created_by_admin_id=eq.${encodeURIComponent(actor.id)}`;
}
