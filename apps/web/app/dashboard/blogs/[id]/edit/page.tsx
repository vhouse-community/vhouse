import { notFound } from "next/navigation";
import { BlogWriting } from "../../../../../components/feature/blog-writing";

export default async function EditBlogPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) notFound();
  return <BlogWriting key={id} id={id} />;
}
