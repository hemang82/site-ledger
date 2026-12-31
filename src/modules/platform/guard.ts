import "server-only";
import {redirect} from "next/navigation";
import {getViewer} from "@/modules/auth/session";
export async function requirePlatformAdmin(){
 const user=await getViewer();
 if(!user)redirect("/admin/login");
 if(user.platformRole!=="super_admin")redirect("/no-access");
 return user;
}
