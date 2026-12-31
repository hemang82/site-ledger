import type {MetadataRoute} from "next";
import {siteTheme} from "@/lib/theme";
export default function manifest():MetadataRoute.Manifest{
 return {name:"SiteLedger",short_name:"SiteLedger",description:"Construction management workspace",start_url:"/",display:"standalone",background_color:siteTheme.background,theme_color:siteTheme.primary,icons:[{src:"/icon.svg",sizes:"any",type:"image/svg+xml",purpose:"any"}]};
}
