import { useState } from 'react';
import { useUserRole } from '@/hooks/useUserRole';
import { useAgencyTaskOrdersStaff } from '@/hooks/useAgencyPortal';
import { AgencyTaskOrderEditor } from '@/components/vendors/AgencyTaskOrderEditor';
import { AgencyTaskOrderRow } from '@/components/vendors/AgencyTaskOrderRow';

/** Site page: the agency task orders written for this site. Admins and managers only (it carries agency rates). */
export function LocationAgencyTaskOrders({ locationId }: { locationId: string }) {
  const { isAdmin, isManager } = useUserRole();
  const orders = useAgencyTaskOrdersStaff({ locationId }, isAdmin || isManager);
  const [open, setOpen] = useState<{ id: string; vendorId: string; vendorName: string } | null>(null);
  if (!(isAdmin || isManager) || !orders.data?.length) return null;
  return (
    <section aria-label="Agency task orders" className="space-y-2">
      <h2 className="font-semibold">Agency task orders</h2>
      <p className="text-sm text-muted-foreground">New agency task orders are created from the agency's vendor page.</p>
      <ul className="divide-y rounded-md border">{orders.data.map((o) => <AgencyTaskOrderRow key={o.id} order={o} showAgency onOpen={() => setOpen({ id: o.id, vendorId: o.vendor_id, vendorName: o.vendor_name })} />)}</ul>
      {open && <AgencyTaskOrderEditor key={open.id} vendorId={open.vendorId} vendorName={open.vendorName} orderId={open.id} onClose={() => setOpen(null)} />}
    </section>
  );
}
