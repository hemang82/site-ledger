import {redirect} from "next/navigation";
import {requireTenant} from "@/modules/auth/session";
import {canListLedger} from "@/modules/finance/access";
export default async function Categories(){
 const ctx=await requireTenant();
 redirect(canListLedger(ctx)?"/workspace/ledger":"/no-access");
}
