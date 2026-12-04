import { NewsletterPage } from "../../components/hub/hub";
export default async function Page({searchParams}:{searchParams:Promise<{token?:string}>}) {const {token}=await searchParams;return <NewsletterPage token={token}/>;}
