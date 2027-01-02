export function statementPeriods(today:string){
 const year=Number(today.slice(0,4)),fy=Number(today.slice(5,7))>=4?year:year-1;
 return {today:{from:today,to:today},month:{from:today.slice(0,7)+"-01",to:today},financial:{from:fy+"-04-01",to:today},previous:{from:(fy-1)+"-04-01",to:fy+"-03-31"},calendar:{from:year+"-01-01",to:today},all:{from:"",to:""}};
}
