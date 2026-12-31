import type {Metadata,Viewport} from "next";
import {siteTheme} from "@/lib/theme";
import {getLocale} from "@/lib/i18n";
import "./globals.css";
export const metadata:Metadata={title:{default:"SiteLedger",template:"%s | SiteLedger"},description:"Construction site management and accounting for India."};
export const viewport:Viewport={themeColor:siteTheme.primary};
export default async function RootLayout({children}:{children:React.ReactNode}){
  return <html lang={await getLocale()}><body>{children}</body></html>;
}
