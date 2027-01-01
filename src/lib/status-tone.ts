/** Present existing action result codes without altering action behavior. */
export function statusTone(code:string):"success"|"warning"|"danger"|"info" {
 if(["role_saved","role_created","team_saved","invitation_sent","company_saved","plan_saved","trial_started","payment_submitted","payment_approved","payment_rejected"].includes(code))return "success";
 if(["setup_required","email_paused","too_many","invite_signin"].includes(code))return "warning";
 if(["check_email","reset_sent"].includes(code))return "info";
 return "danger";
}
