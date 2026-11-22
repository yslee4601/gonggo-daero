import { Suspense } from "react";
import { PostingWorkspace } from "../components/posting-workspace";
import { headers } from "next/headers";
import { clovaConfigured, isAllowedOcrHost } from "@/lib/ai/client";

async function WorkspaceForHost() {
  return <PostingWorkspace imageInput={isAllowedOcrHost((await headers()).get("host"))} />;
}

export default function Home() {
  if (!clovaConfigured()) return <PostingWorkspace imageInput={false} />;
  return <Suspense fallback={null}><WorkspaceForHost /></Suspense>;
}
