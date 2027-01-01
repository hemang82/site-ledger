import {incomeCategories,expenseCategories} from "./policy";
import type {CategoryOption} from "./read";
import type en from "@/messages/en.json";
type T=typeof en;
export function categoryName(t:T,categories:CategoryOption[],code:string){return categories.find(c=>c.id===code)?.name??(t["finance_cat_"+code as keyof T]||"—");}
export function categoryChoices(t:T,categories:CategoryOption[],kind:"in"|"out",current=""){return [...(kind==="in"?incomeCategories:expenseCategories).map(id=>({id,name:categoryName(t,categories,id)})),...categories.filter(c=>c.kind===kind&&(c.active||c.id===current)).map(c=>({id:c.id,name:c.name+(c.active?"":" ("+t.inactive+")")}))];}
