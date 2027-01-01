import {LaborDirectory,type DirectoryParams} from "@/components/labor-directory";
export default function Contractors({searchParams}:{searchParams:DirectoryParams}){return <LaborDirectory kind="contractor" searchParams={searchParams}/>;}
