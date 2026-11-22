import { PostingWorkspace } from "../components/posting-workspace";
import { clovaConfigured } from "@/lib/ai/client";

export default function Home() {
  return <PostingWorkspace imageInput={clovaConfigured()} />;
}
