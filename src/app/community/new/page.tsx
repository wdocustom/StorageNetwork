import { loadTopics, requireMember } from "@/lib/server/community";
import NewPost from "./NewPost";

export default async function NewPostPage({ searchParams }: { searchParams: Promise<{ topic?: string }> }) {
  await requireMember("/community/new");
  const [topics, { topic }] = await Promise.all([loadTopics(), searchParams]);
  const start = topics.find((t) => t.slug === topic) ?? topics.find((t) => t.slug === "general") ?? topics[0];
  return <NewPost topics={topics} start={start?.id ?? ""} />;
}
