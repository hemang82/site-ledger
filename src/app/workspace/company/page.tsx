import {redirect} from "next/navigation";
import {requireTenant} from "@/modules/auth/session";
import {getMessages,getLocale} from "@/lib/i18n";
import {CompanyProfile} from "@/modules/masters/models";
import {ProfileForm,type ProfileValues} from "@/components/master-forms";
import {companyDataKey} from "@/modules/masters/secret";
export default async function Company(){
 const [ctx,t,lang]=await Promise.all([requireTenant(),getMessages(),getLocale()]);
 if(!ctx.owner)redirect("/no-access");
 const record=await CompanyProfile.findOne({organizationId:ctx.organization._id}).lean();
 const v:ProfileValues={revision:record?.revision??0,legalName:record?.legalName??ctx.organization.name,proprietor:record?.proprietor??"",address:record?.address??"",city:record?.city??"",district:record?.district??"",pincode:record?.pincode??"",stateCode:record?.stateCode??"",pan:record?.pan??"",gstin:record?.gstin??"",udyam:record?.udyam??"",udyamCategory:record?.udyamCategory??"",signatory:record?.signatory??"",gstDefault:record?.gstDefault??"none",bankName:record?.bankName??"",branch:record?.branch??"",ifsc:record?.ifsc??"",bankLast4:record?.bankLast4??""};
 let keyConfigured=false;try{companyDataKey();keyConfigured=true;}catch{}
 return <div className="grid gap-5"><div className="page-heading"><div><h1>{t.company_profile}</h1><p className="muted">{t.company_profile_desc}</p></div><span className="state-chip" data-tone={record?"success":"warning"}>{record?t.profile_configured:t.profile_incomplete}</span></div><ProfileForm key={v.revision} t={t} lang={lang} organizationId={String(ctx.organization._id)} profile={v} keyConfigured={keyConfigured}/></div>;
}
