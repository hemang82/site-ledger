export function mayManage(owner:boolean,activeOrganizationId:string,submittedOrganizationId:unknown){
 return owner&&activeOrganizationId===submittedOrganizationId;
}
export function mayChangeMember(ownerId:string,targetUserId:string){return ownerId!==targetUserId;}
export function invitationIdentity(invitationEmail:string,userEmail:string|null,existingUser:boolean){
 return existingUser?userEmail===invitationEmail:userEmail===null;
}
