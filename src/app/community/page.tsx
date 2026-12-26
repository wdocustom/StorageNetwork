import { loadPosts, loadTopics, requireMember } from "@/lib/server/community";
import PostList from "./PostList";

export default async function CommunityPage() {
  const me = await requireMember("/community");
  const topics = await loadTopics();
  return <PostList posts={await loadPosts(me, topics)} topics={topics} />;
}
