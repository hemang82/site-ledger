"use client";
export function AttendancePrint({label}:{label:string}){return <button className="button secondary" onClick={()=>window.print()}>{label}</button>;}
