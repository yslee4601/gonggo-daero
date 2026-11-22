import { PostingWorkspace } from "../components/posting-workspace";
import { headers } from "next/headers";
import { clovaConfigured, isLocalOcrHost } from "@/lib/ai/client";

export default async function Home() {
  const imageInput = clovaConfigured() && isLocalOcrHost((await headers()).get("host"));
  return <PostingWorkspace imageInput={imageInput} />;
}
