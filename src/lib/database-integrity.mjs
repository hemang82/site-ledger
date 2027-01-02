// Read-only relationship checks. Mongoose ref metadata is not a foreign-key
// constraint; check actual references and same-tenant membership/role pairs.
const references = [
  ["finance_accounts","organizationId","organizations"],
  ["finance_accounts","createdBy","users"],
  ["finance_accounts","updatedBy","users"],
  ["finance_accounts","siteId","sites",true],
  ["finance_categories","organizationId","organizations"],
  ["finance_categories","createdBy","users"],
  ["finance_categories","updatedBy","users"],
  ["ledger_entries","organizationId","organizations"],
  ["ledger_entries","createdBy","users"],
  ["ledger_entries","updatedBy","users"],
  ["ledger_entries","accountId","finance_accounts"],
  ["ledger_entries","toAccountId","finance_accounts",true],
  ["ledger_entries","siteId","sites",true],
  ["ledger_entries","customCategoryId","finance_categories",true],
  ["ledger_entries","workerPaymentId","worker_payments",true],
  ["ledger_postings","organizationId","organizations"],
  ["ledger_postings","createdBy","users"],
  ["ledger_postings","entryId","ledger_entries"],
  ["ledger_postings","accountId","finance_accounts"],
  ["labour_payments","organizationId","organizations"],
  ["labour_payments","createdBy","users"],
  ["labour_payments","updatedBy","users"],
  ["labour_payments","workerId","workers"],
  ["labour_payments","siteId","sites"],
  ["worker_payments","organizationId","organizations"],
  ["worker_payments","createdBy","users"],
  ["worker_payments","updatedBy","users"],
  ["worker_payments","ledgerEntryId","ledger_entries"],
  ["worker_payments","workerId","workers"],
  ["worker_payments","accountId","finance_accounts"],
  ["worker_payments","siteId","sites"],
  ["organizations", "ownerId", "users"], ["organizations", "createdBy", "users", true],
  ["roles", "organizationId", "organizations"],
  ["organization_members", "organizationId", "organizations"], ["organization_members", "userId", "users"],
  ["organization_members", "roleId", "roles", true],
  ["sessions", "userId", "users"], ["auth_tokens", "userId", "users"], ["password_resets", "userId", "users"],
  ["invitations", "organizationId", "organizations"], ["invitations", "roleId", "roles"], ["invitations", "invitedBy", "users"],
  ["audit_logs", "organizationId", "organizations"], ["audit_logs", "actorId", "users"],
  ["owner_invitations", "invitedBy", "users"], ["platform_audit_logs", "actorId", "users"],
  ["subscription_plans","createdBy","users"],
  ["subscription_payments","organizationId","organizations"], ["subscription_payments","plan.planId","subscription_plans"], ["subscription_payments","submittedBy","users"], ["subscription_payments","reviewedBy","users",true],
  ["company_profiles","organizationId","organizations"],["company_profiles","updatedBy","users"],
  ["clients","organizationId","organizations"],["clients","createdBy","users"],["clients","updatedBy","users"],
  ["sites","organizationId","organizations"],["sites","clientId","clients",true],["sites","createdBy","users"],["sites","updatedBy","users"],
  ["worker_trades","organizationId","organizations"],["worker_trades","createdBy","users"],["worker_trades","updatedBy","users"],
  ["contractors","organizationId","organizations"],["contractors","createdBy","users"],["contractors","updatedBy","users"],
  ["workers","organizationId","organizations"],["workers","createdBy","users"],["workers","updatedBy","users"],
  ["attendance","organizationId","organizations"],["attendance","workerId","workers"],["attendance","siteId","sites"],["attendance","createdBy","users"],["attendance","updatedBy","users"],
  ["workers","siteId","sites"],["workers","tradeId","worker_trades",true],["workers","contractorId","contractors",true],
  ["subscription_periods","organizationId","organizations"], ["subscription_periods","plan.planId","subscription_plans"], ["subscription_periods","createdBy","users"], ["subscription_periods","paymentId","subscription_payments",true],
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
  const [paidPeriods] = await db.collection("subscription_periods").aggregate([
    {$match:{kind:"paid"}},
    {$lookup:{from:"subscription_payments",let:{id:"$paymentId",org:"$organizationId",plan:"$plan",cycle:"$cycle"},pipeline:[
      {$match:{status:"approved",$expr:{$and:[{$eq:["$_id","$$id"]},{$eq:["$organizationId","$$org"]},{$eq:["$plan","$$plan"]},{$eq:["$cycle","$$cycle"]}]}}},
    ],as:"related"}},
    {$match:{related:{$size:0}}},{$count:"violations"},
  ]).toArray();
  results["subscription_periods.approved_same_company_payment"]=paidPeriods?.violations??0;
  const [paymentPeriods] = await db.collection("subscription_payments").aggregate([
    {$lookup:{from:"subscription_periods",localField:"_id",foreignField:"paymentId",as:"periods"}},
    {$match:{$expr:{$ne:[{$size:"$periods"},{$cond:[{$eq:["$status","approved"]},1,0]}]}}},
    {$count:"violations"},
  ]).toArray();
  results["subscription_payments.approval_period_count"]=paymentPeriods?.violations??0;
  const [overlap]=await db.collection("subscription_periods").aggregate([
    {$setWindowFields:{partitionBy:"$organizationId",sortBy:{startsAt:1,_id:1},output:{previousEnd:{$max:"$endsAt",window:{documents:["unbounded",-1]}}}}},
    {$match:{$expr:{$or:[{$gte:["$startsAt","$endsAt"]},{$gt:["$previousEnd","$startsAt"]}]}}},{$count:"violations"},
  ]).toArray();
  results["subscription_periods.nonoverlap"]=overlap?.violations??0;
  const [siteClients]=await db.collection("sites").aggregate([
    {$match:{clientId:{$exists:true,$ne:null}}},
    {$lookup:{from:"clients",let:{id:"$clientId",org:"$organizationId"},pipeline:[{$match:{$expr:{$and:[{$eq:["$_id","$$id"]},{$eq:["$organizationId","$$org"]}]}}}],as:"related"}},
    {$match:{related:{$size:0}}},{$count:"violations"}
  ]).toArray();
  results["sites.client_same_tenant"]=siteClients?.violations??0;
  const [siteAssignments]=await db.collection("organization_members").aggregate([
    {$unwind:"$assignedSiteIds"},
    {$lookup:{from:"sites",let:{id:"$assignedSiteIds",org:"$organizationId"},pipeline:[{$match:{$expr:{$and:[{$eq:["$_id","$$id"]},{$eq:["$organizationId","$$org"]}]}}}],as:"related"}},
    {$match:{related:{$size:0}}},{$count:"violations"}
  ]).toArray();
  results["organization_members.assigned_site_same_tenant"]=siteAssignments?.violations??0;
  for(const [field,target,optional] of [["siteId","sites",false],["tradeId","worker_trades",true],["contractorId","contractors",true]]){
    const [row]=await db.collection("workers").aggregate([
      ...(optional?[{$match:{[field]:{$exists:true,$ne:null}}}]:[]),
      {$lookup:{from:target,let:{id:"$"+field,org:"$organizationId"},pipeline:[{$match:{$expr:{$and:[{$eq:["$_id","$$id"]},{$eq:["$organizationId","$$org"]}]}}}],as:"related"}},
      {$match:{related:{$size:0}}},{$count:"violations"}
    ]).toArray();
    results["workers."+field+"_same_tenant"]=row?.violations??0;
  }
  const [activeSite]=await db.collection("workers").aggregate([
    {$match:{active:true}},
    {$lookup:{from:"sites",localField:"siteId",foreignField:"_id",as:"site"}},
    {$match:{"site.archived":true}},{$count:"violations"}
  ]).toArray();
  results["workers.active_on_archived_site"]=activeSite?.violations??0;
  const [tradePair]=await db.collection("workers").aggregate([
    {$match:{$expr:{$ne:[{$eq:["$tradeCode","custom"]},{$ne:[{$ifNull:["$tradeId",null]},null]}]}}},{$count:"violations"}
  ]).toArray();
  results["workers.valid_trade_pair"]=tradePair?.violations??0;
  for(const [field,target] of [["siteId","sites"],["workerId","workers"]]){
    const [row]=await db.collection("attendance").aggregate([
      {$lookup:{from:target,let:{id:"$"+field,org:"$organizationId"},pipeline:[{$match:{$expr:{$and:[{$eq:["$_id","$$id"]},{$eq:["$organizationId","$$org"]}]}}}],as:"related"}},
      {$match:{related:{$size:0}}},{$count:"violations"}
    ]).toArray();
    results["attendance."+field+"_same_tenant"]=row?.violations??0;
  }
  const [duplicates]=await db.collection("attendance").aggregate([
    {$group:{_id:{org:"$organizationId",worker:"$workerId",date:"$date"},count:{$sum:1}}},
    {$match:{count:{$gt:1}}},{$count:"violations"}
  ]).toArray();
  results["attendance.unique_worker_day"]=duplicates?.violations??0;
  const [badWages]=await db.collection("attendance").aggregate([
    {$match:{$expr:{$ne:["$wagePaise",{$floor:{$divide:[{$add:[{$multiply:[{$switch:{branches:[{case:{$eq:["$status","P"]},then:2},{case:{$eq:["$status","H"]},then:1}],default:0}},"$rateSnapshotPaise"]},{$multiply:["$otHalfHours","$otRateSnapshotPaise"]},1]},2]}}]}}},
    {$count:"violations"}
  ]).toArray();
  results["attendance.calculated_wage"]=badWages?.violations??0;

  for(const [collection,field,target,optional] of references.filter(([c,,t])=>["finance_accounts","ledger_entries","ledger_postings","worker_payments","labour_payments"].includes(c)&&!["organizations","users"].includes(t))){
    const [row]=await db.collection(collection).aggregate([
      ...(optional?[{$match:{[field]:{$exists:true,$ne:null}}}]:[]),
      {$lookup:{from:target,let:{id:"$"+field,org:"$organizationId"},pipeline:[{$match:{$expr:{$and:[{$eq:["$_id","$$id"]},{$eq:["$organizationId","$$org"]}]}}}],as:"related"}},
      {$match:{related:{$size:0}}},{$count:"violations"}
    ]).toArray();
    results[collection+"."+field+"_same_tenant"]=row?.violations??0;
  }
  results["labour_payments.independent"]=await db.collection("labour_payments").countDocuments({$or:[{accountId:{$exists:true}},{ledgerEntryId:{$exists:true}}]});
  // Historical pairs remain immutable; validate both directions and their original amounts.
  const [links]=await db.collection("worker_payments").aggregate([
    {$lookup:{from:"ledger_entries",localField:"ledgerEntryId",foreignField:"_id",as:"entry"}},
    {$unwind:{path:"$entry",preserveNullAndEmptyArrays:true}},
    {$match:{$expr:{$or:[
      {$ne:["$entry.source","worker"]},{$ne:["$entry.kind","out"]},{$ne:["$entry.categoryCode","labor"]},
      {$ne:["$entry.workerPaymentId","$_id"]},{$ne:["$entry.party","$workerNameSnapshot"]},
      ...["organizationId","accountId","siteId","date","amountPaise","revision","status","reference","note","voidReason"].map(key=>({$ne:["$entry."+key,"$"+key]}))
    ]}}},{$count:"violations"}
  ]).toArray();
  results["worker_payments.ledger_mirror"]=links?.violations??0;
  const [reverseLinks]=await db.collection("ledger_entries").aggregate([
    {$lookup:{from:"worker_payments",localField:"_id",foreignField:"ledgerEntryId",as:"payments"}},
    {$match:{$expr:{$or:[{$ne:[{$size:"$payments"},{$cond:[{$eq:["$source","worker"]},1,0]}]},{$ne:[{$eq:["$source","worker"]},{$ne:[{$ifNull:["$workerPaymentId",null]},null]}]}]}}},
    {$count:"violations"}
  ]).toArray();
  results["ledger_entries.worker_payment_count"]=reverseLinks?.violations??0;
  // Compare the append-only signed postings with the effective entry legs, grouped by date.
  const [postings]=await db.collection("ledger_postings").aggregate([
    {$project:{organizationId:1,entryId:1,accountId:1,date:"$effectiveDate",signed:{$toDecimal:{$toLong:"$signedPaise"}}}},
    {$unionWith:{coll:"ledger_entries",pipeline:[
      {$match:{status:"posted"}},
      {$project:{organizationId:1,entryId:"$_id",date:1,legs:{$concatArrays:[
        [{accountId:"$accountId",signed:{$cond:[{$eq:["$kind","in"]},{$multiply:[-1,{$toDecimal:{$toLong:"$amountPaise"}}]},{$toDecimal:{$toLong:"$amountPaise"}}]}}],
        {$cond:[{$eq:["$kind","transfer"]},[{accountId:"$toAccountId",signed:{$multiply:[-1,{$toDecimal:{$toLong:"$amountPaise"}}]}}],[]]}
      ]}}},
      {$unwind:"$legs"},{$project:{organizationId:1,entryId:1,date:1,accountId:"$legs.accountId",signed:"$legs.signed"}}
    ]}},
    {$group:{_id:{organizationId:"$organizationId",entryId:"$entryId",accountId:"$accountId",date:"$date"},difference:{$sum:"$signed"}}},
    {$match:{$expr:{$ne:["$difference",0]}}},{$count:"violations"}
  ],{allowDiskUse:true}).toArray();
  results["ledger_postings.effective_balance"]=postings?.violations??0;
  return results;
}
