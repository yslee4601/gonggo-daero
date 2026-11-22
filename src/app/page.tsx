import { Suspense } from "react";
import { PostingWorkspace } from "../components/posting-workspace";
import { headers } from "next/headers";
import { clovaConfigured, isLocalOcrHost } from "@/lib/ai/client";

async function LocalWorkspace() {
  return <PostingWorkspace imageInput={isLocalOcrHost((await headers()).get("host"))} />;
}

export default function Home() {
  if (!clovaConfigured()) return <PostingWorkspace imageInput={false} />;
  return <Suspense fallback={null}><LocalWorkspace /></Suspense>;
}
