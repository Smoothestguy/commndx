// The agency's own name and logo, as shown in its portal and on its workers' onboarding and profile pages.
// The logo is private: pages get a link that works for one hour.
// deno-lint-ignore no-explicit-any
type Db = any;
export const LOGO_BUCKET = 'agency-logos';
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;

/** PNG, JPEG or WebP, told from the first bytes of the file. Anything else (SVG, GIF, a renamed file) is refused. */
export function imageKind(b: Uint8Array): { ext: string; mime: string } | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: 'png', mime: 'image/png' };
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: 'jpg', mime: 'image/jpeg' };
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return { ext: 'webp', mime: 'image/webp' };
  return null;
}
export async function logoUrl(db: Db, path: string | null): Promise<string | null> {
  if (!path) return null;
  const { data, error } = await db.storage.from(LOGO_BUCKET).createSignedUrl(path, 3600);
  return error ? null : data?.signedUrl ?? null;
}
export type AgencyBrand = { name: string; logo_url: string | null };
/** Branding for a worker's page: only when the person belongs to a vendor marked as a staffing agency. */
export async function agencyBrandFor(db: Db, personnelId: string | null | undefined): Promise<AgencyBrand | null> {
  if (!personnelId) return null;
  const { data: p } = await db.from('personnel').select('vendor_id').eq('id', personnelId).maybeSingle();
  if (!p?.vendor_id) return null;
  const [{ data: v }, { data: s }] = await Promise.all([
    db.from('vendors').select('name, is_staffing_agency, logo_url, deleted_at').eq('id', p.vendor_id).maybeSingle(),
    db.from('agency_settings').select('display_name, logo_path').eq('vendor_id', p.vendor_id).maybeSingle(),
  ]);
  if (!v?.is_staffing_agency || v.deleted_at) return null;
  return { name: (s?.display_name ?? '').trim() || v.name, logo_url: (await logoUrl(db, s?.logo_path ?? null)) ?? v.logo_url ?? null };
}
