import type {MetadataRoute} from "next";
export default function manifest():MetadataRoute.Manifest{
 return {name:"SiteLedger",short_name:"SiteLedger",description:"Construction management workspace",start_url:"/",display:"standalone",background_color:"#f3f7f7",theme_color:"#087c70",icons:[{src:"/icon.svg",sizes:"any",type:"image/svg+xml",purpose:"any"}]};
}
