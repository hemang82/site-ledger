"use client";
import Link from "next/link";
import {usePathname} from "next/navigation";

export function WorkspaceNavLink({href,children}:{href:string;children:React.ReactNode}){
 const pathname=usePathname();
 const current=pathname===href||(!["/admin","/workspace","/preview"].includes(href)&&pathname.startsWith(href+"/"));
 return <Link href={href} aria-current={current?"page":undefined}>{children}</Link>;
}
