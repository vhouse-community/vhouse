import { ArticlePage } from "../../../components/hub/hub";
export default async function BlogPost({params}: {params: Promise<{slug:string}>}) { const {slug} = await params; return <ArticlePage slug={slug} />; }
