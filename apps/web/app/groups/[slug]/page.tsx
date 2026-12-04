import { GroupPage } from "../../../components/hub/hub";
export default async function Page({params}:{params:Promise<{slug:string}>}) {const {slug}=await params; return <GroupPage slug={slug}/>;}
