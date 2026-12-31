export const permissions = [
  "dashboard.view","sites.view","sites.create","sites.update","sites.archive",
  "clients.view","clients.create","clients.update","workers.view","workers.create","workers.update",
  "attendance.view","attendance.create","attendance.update","payroll.view","payroll.post",
  "accounts.view","accounts.manage","ledger.view","ledger.post","ledger.reverse",
  "billing.view","billing.create","billing.finalize","billing.receive","reports.view","reports.export",
  "team.view","roles.manage","subscription.manage","company.manage"
] as const;
export type Permission = typeof permissions[number];
export const delegablePermissions=permissions.filter(p=>p!=="roles.manage"&&p!=="subscription.manage"&&p!=="company.manage");
export function isPermission(value: string): value is Permission {
  return (permissions as readonly string[]).includes(value);
}
export function canAccess(input: {
  organizationId:string; targetOrganizationId:string; active:boolean; owner:boolean;
  permissions:readonly string[]; siteAccess:"all"|"assigned"; assignedSiteIds:readonly string[];
}, permission:Permission, siteId?:string) {
  if (!input.active || input.organizationId!==input.targetOrganizationId) return false;
  if (!input.owner && !input.permissions.includes(permission)) return false;
  return input.owner || input.siteAccess==="all" || (!!siteId && input.assignedSiteIds.includes(siteId));
}
export function tenantFilter(organizationId:string, id?:string) {
  if (!/^[a-f0-9]{24}$/i.test(organizationId) || (id!==undefined && !/^[a-f0-9]{24}$/i.test(id))) throw new Error("Invalid identifier");
  return id===undefined ? {organizationId} : {organizationId,_id:id};
}
