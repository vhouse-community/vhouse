import { MessagesPage } from "../../components/hub/hub";
export default async function Page({searchParams}:{searchParams:Promise<{to?:string}>}) {const {to}=await searchParams;return <MessagesPage to={to}/>;}
