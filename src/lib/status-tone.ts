/** Present existing action result codes without altering action behavior. */
export function statusTone(code:string):"success"|"warning"|"danger"|"info" {
 if(["role_saved","role_created","team_saved","invitation_sent","company_saved","plan_saved","trial_started","payment_submitted","payment_approved","payment_rejected","profile_saved","client_saved","site_saved","worker_saved","trade_saved","contractor_saved","attendance_saved","attendance_upad_saved","finance_account_saved","finance_category_saved","finance_entry_saved","finance_entry_voided","labour_settled","labour_payment_voided"].includes(code))return "success";
 if(["setup_required","email_paused","too_many","invite_signin","company_key_required","site_limit_reached","site_feature_unavailable","user_limit_reached","worker_feature_unavailable","worker_already_saved","site_has_active_workers","attendance_nothing_to_mark","attendance_feature_unavailable","attendance_bulk_limit","finance_already_saved","finance_feature_unavailable"].includes(code))return "warning";
 if(["check_email","reset_sent"].includes(code))return "info";
 return "danger";
}
