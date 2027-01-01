import {LaborDirectory,type DirectoryParams} from "@/components/labor-directory";
export default function Trades({searchParams}:{searchParams:DirectoryParams}){return <LaborDirectory kind="trade" searchParams={searchParams}/>;}
