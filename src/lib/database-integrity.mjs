// Read-only relationship checks. Mongoose ref metadata is not a foreign-key
// constraint; check actual references and same-tenant membership/role pairs.
const references = [
  ["organizations", "ownerId", "users"], ["organizations", "createdBy", "users", true],
  ["roles", "organizationId", "organizations"],
  ["organization_members", "organizationId", "organizations"], ["organization_members", "userId", "users"],
  ["organization_members", "roleId", "roles", true],
  ["sessions", "userId", "users"], ["auth_tokens", "userId", "users"], ["password_resets", "userId", "users"],
  ["invitations", "organizationId", "organizations"], ["invitations", "roleId", "roles"], ["invitations", "invitedBy", "users"],
  ["audit_logs", "organizationId", "organizations"], ["audit_logs", "actorId", "users"],
  ["owner_invitations", "invitedBy", "users"], ["platform_audit_logs", "actorId", "users"],
];

/** @param {import("mongoose").mongo.Db} db */
export async function checkRelationships(db) {
  /** @type {Record<string, number>} */
  const results = {};
  for (const [collection, field, target, optional] of references) {
    const path = String(field);
    const pipeline = [
      ...(optional ? [{ $match: { [path]: { $exists: true, $ne: null } } }] : []),
      { $lookup: { from: String(target), localField: path, foreignField: "_id", as: "related" } },
      { $match: { related: { $size: 0 } } },
      { $count: "violations" },
    ];
    const [row] = await db.collection(String(collection)).aggregate(pipeline).toArray();
    results[collection + "." + field + " → " + target] = row?.violations ?? 0;
  }
  for (const collection of ["organization_members", "invitations"]) {
    const [row] = await db.collection(collection).aggregate([
      { $match: { roleId: { $exists: true, $ne: null } } },
      { $lookup: { from: "roles", let: { role: "$roleId", org: "$organizationId" }, pipeline: [
        { $match: { $expr: { $and: [{ $eq: ["$_id", "$$role"] }, { $eq: ["$organizationId", "$$org"] }] } } },
      ], as: "related" } },
      { $match: { related: { $size: 0 } } },
      { $count: "violations" },
    ]).toArray();
    results[collection + ".role_same_tenant"] = row?.violations ?? 0;
  }
  const [owners] = await db.collection("organizations").aggregate([
    { $lookup: { from: "organization_members", let: { org: "$_id", owner: "$ownerId" }, pipeline: [
      { $match: { status: "active", siteAccess: "all", $expr: { $and: [{ $eq: ["$organizationId", "$$org"] }, { $eq: ["$userId", "$$owner"] }] } } },
    ], as: "related" } },
    { $match: { related: { $not: { $size: 1 } } } }, { $count: "violations" },
  ]).toArray();
  results["organizations.valid_owner_membership"] = owners?.violations ?? 0;
  const [members] = await db.collection("organization_members").aggregate([
    { $lookup: { from: "organizations", localField: "organizationId", foreignField: "_id", as: "org" } },
    { $unwind: "$org" },
    { $match: { roleId: null, $expr: { $ne: ["$userId", "$org.ownerId"] } } },
    { $count: "violations" },
  ]).toArray();
  results["organization_members.non_owner_requires_role"] = members?.violations ?? 0;
  const [platformMembers] = await db.collection("organization_members").aggregate([
    { $lookup: { from: "users", localField: "userId", foreignField: "_id", as: "user" } },
    { $match: { "user.platformRole": "super_admin" } }, { $count: "violations" },
  ]).toArray();
  results["organization_members.no_platform_admin"] = platformMembers?.violations ?? 0;
  return results;
}
